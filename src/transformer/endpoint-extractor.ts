/**
 * OpenAPI에서 엔드포인트 정보를 추출하는 변환기
 * @module transformer/endpoint-extractor
 */

import { sample as generateSample } from "openapi-sampler";
import type { OpenAPIV3 } from "openapi-types";
import type {
  EndpointInfo,
  HttpMethod,
  ParameterInfo,
  RequestBodyInfo,
  ResponseInfo,
  SampleInfo,
  SchemaPropertyInfo,
  SecuritySchemeInfo,
  XlsxData,
} from "../models/types";
import { isFileContentType } from "../utils/common";

/** 지원하는 HTTP 메서드 목록 */
const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PATCH", "PUT", "DELETE", "HEAD", "OPTIONS"];

/** $ref를 해소한 문서를 시트와 미리 보기가 공유하는 데이터로 변환한다. */
export function extractEndpoints(document: OpenAPIV3.Document): XlsxData {
  const { title, version, description } = document.info;
  const endpoints: EndpointInfo[] = [];
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    if (!item) continue;
    for (const method of HTTP_METHODS) {
      const operation = item[method.toLowerCase() as Lowercase<HttpMethod>];
      if (operation) endpoints.push(extractEndpointInfo(path, method, operation, item));
    }
  }
  return {
    meta: {
      title,
      version,
      description: description ?? "",
      servers: (document.servers ?? []).map(({ url, description }) => ({ url, description })),
    },
    securitySchemes: Object.entries(document.components?.securitySchemes ?? {}).map(
      ([name, entry]) => securityScheme(name, entry as OpenAPIV3.SecuritySchemeObject)
    ),
    endpoints,
    tags: (document.tags ?? []).map(({ name, description }) => ({ name, description })),
  };
}

function securityScheme(name: string, scheme: OpenAPIV3.SecuritySchemeObject): SecuritySchemeInfo {
  const result: SecuritySchemeInfo = { name, type: scheme.type, description: scheme.description };
  if (scheme.type === "apiKey") {
    result.in = scheme.in as SecuritySchemeInfo["in"];
    result.parameterName = scheme.name;
  } else if (scheme.type === "http") {
    result.scheme = scheme.scheme;
    result.bearerFormat = scheme.bearerFormat;
  }
  return result;
}

function extractEndpointInfo(
  path: string,
  method: HttpMethod,
  operation: OpenAPIV3.OperationObject,
  pathItem: OpenAPIV3.PathItemObject
): EndpointInfo {
  // operation-level 파라미터가 동일한 path-level 파라미터를 대체합니다.
  const paramMap = new Map<string, OpenAPIV3.ParameterObject>();
  for (const params of [pathItem.parameters, operation.parameters]) {
    for (const param of (params ?? []) as OpenAPIV3.ParameterObject[]) {
      paramMap.set(`${param.in}|${param.name}`, param);
    }
  }

  return {
    method,
    path,
    summary: operation.summary ?? "",
    description: operation.description ?? "",
    parameters: Array.from(paramMap.values(), extractParameterInfo),
    requestBodies: extractAllRequestBodies(
      operation.requestBody as OpenAPIV3.RequestBodyObject | undefined
    ),
    responses: extractResponsesInfo(operation.responses),
    tags: operation.tags ?? [],
    operationId: operation.operationId,
  };
}

function extractParameterInfo(param: OpenAPIV3.ParameterObject): ParameterInfo {
  const schema = param.schema as Schema | undefined;
  const example = param.example ?? schema?.example;
  const type =
    schema?.type === "array" && schema.items
      ? `array<${(schema.items as Schema).type ?? "string"}>`
      : (schema?.type ?? "string");
  return {
    name: param.name,
    in: param.in as ParameterInfo["in"],
    required: param.required ?? false,
    type,
    format: schema?.format,
    description: param.description,
    example: example === undefined ? undefined : formatParameterExample(param, example),
  };
}

function formatParameterExample(param: OpenAPIV3.ParameterObject, example: unknown): string {
  if (param.in !== "query") return typeof example === "string" ? example : JSON.stringify(example);
  const key = encodeURIComponent(param.name);
  const encode = (value: unknown) => encodeURIComponent(String(value));
  if (!Array.isArray(example)) return `${key}=${encode(example)}`;
  const explode = param.explode ?? (param.style ?? "form") === "form";
  return explode
    ? example.map((v) => `${key}=${encode(v)}`).join("&")
    : `${key}=${example.map(encode).join(",")}`;
}

/**
 * 모든 요청 본문 정보를 추출합니다 (여러 Content-Type 지원).
 * application/octet-stream, multipart/* 는 파일 첨부로 별도 분리합니다.
 */
function extractAllRequestBodies(
  requestBody: OpenAPIV3.RequestBodyObject | undefined
): RequestBodyInfo[] {
  if (!requestBody?.content) return [];

  return extractContent(requestBody.content).map((entry) => ({
    required: requestBody.required ?? false,
    ...entry,
  }));
}

/** 요청·응답에서 파일은 개별로, 나머지는 스키마별로 묶는다. */
function extractContent(
  content: OpenAPIV3.RequestBodyObject["content"]
): Omit<RequestBodyInfo, "required">[] {
  const result: Omit<RequestBodyInfo, "required">[] = [];
  const grouped = new Map<string, GroupedContentEntry>();

  const entries = Object.entries(content);
  for (const [contentType, mediaType] of entries) {
    const schemaObject = mediaType.schema as OpenAPIV3.SchemaObject | undefined;
    const resolved = schemaObject && resolveComposedSchema(schemaObject);
    const schema = schemaToString(resolved);
    const properties = extractSchemaProperties(resolved);

    // 파일 관련 content-type은 별도 항목으로 분리
    if (isFileContentType(contentType)) {
      result.push({ contentType, schema: schema || "(파일)", properties, samples: [] });
      continue;
    }

    const signature = entries.length === 1 ? schema : buildSchemaSignature(schema, properties);
    let group = grouped.get(signature);
    if (!group) {
      group = { contentTypes: [], schema, properties, schemaObject, examples: new Map() };
      grouped.set(signature, group);
    }
    group.contentTypes.push(contentType);
    collectExamples(group.examples, mediaType);
  }
  for (const entry of grouped.values()) {
    result.push({
      contentType: entry.contentTypes.join(", "),
      schema: entry.schema,
      properties: entry.properties,
      samples: resolveSamples(entry),
    });
  }

  return result;
}

/** 같은 그룹에서 먼저 나온 이름을 유지하고, 이름 있는 예시가 없을 때만 단일 예시를 사용한다. */
function collectExamples(target: Map<string, SampleInfo>, media: OpenAPIV3.MediaTypeObject) {
  const format = (value: unknown) =>
    typeof value === "string" ? value : JSON.stringify(value, null, 2);
  let named = false;
  for (const [name, entry] of Object.entries(media.examples ?? {})) {
    const { summary, value } = entry as OpenAPIV3.ExampleObject;
    if (value === undefined) continue;
    named = true;
    if (!target.has(name)) target.set(name, { name, summary, value: format(value) });
  }
  if (!named && media.example !== undefined && !target.has("default")) {
    target.set("default", { value: format(media.example) });
  }
}

function extractResponsesInfo(responses: OpenAPIV3.ResponsesObject): ResponseInfo[] {
  return Object.entries(responses).flatMap<ResponseInfo>(([statusCode, entry]) => {
    const { description, content } = entry as OpenAPIV3.ResponseObject;
    const meta = { statusCode, description: description ?? "" };
    const bodies = content ? extractContent(content) : [];
    return bodies.length
      ? bodies.map((body) => ({ ...meta, ...body }))
      : [{ ...meta, properties: [], samples: [] }];
  });
}

type GroupedContentEntry = {
  contentTypes: string[];
  schema: string;
  properties: SchemaPropertyInfo[];
  schemaObject?: OpenAPIV3.SchemaObject;
  examples: Map<string, SampleInfo>;
};

function resolveSamples({ examples, schemaObject }: GroupedContentEntry): SampleInfo[] {
  if (examples.size) return [...examples.values()];
  if (!schemaObject) return [];
  try {
    const value = JSON.stringify(
      generateSample(schemaObject as Parameters<typeof generateSample>[0]),
      null,
      2
    );
    return value ? [{ value }] : [];
  } catch {
    // 자동 예시를 만들 수 없어도 문서 변환은 계속한다.
    return [];
  }
}

function buildSchemaSignature(schema: string, properties: SchemaPropertyInfo[]): string {
  // 구분자 문자가 속성 값에 있어도 필드 경계를 보존한다.
  function normalize(fields: SchemaPropertyInfo[]): unknown[] {
    return [...fields]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ name, type, format, required, description, children }) => [
        name,
        type,
        format ?? "",
        required,
        description ?? "",
        children && normalize(children),
      ]);
  }
  return JSON.stringify([schema, normalize(properties)]);
}

/** 중첩 스키마 추출 최대 깊이 */
const MAX_SCHEMA_DEPTH = 5;

const MAX_COMPOSED_DEPTH = 10;
type Schema = OpenAPIV3.SchemaObject;

// 속성명은 __proto__ 등 객체의 내장 이름도 허용한다.
function resolveComposedSchema(schema: Schema, depth = 0): Schema {
  if (
    depth > MAX_COMPOSED_DEPTH ||
    !(schema.allOf?.length || schema.oneOf?.length || schema.anyOf?.length)
  )
    return schema;
  const { allOf, oneOf, anyOf, ...rest } = schema;
  const properties: NonNullable<Schema["properties"]> = Object.assign(
    Object.create(null),
    schema.properties
  );
  const required = new Set(schema.required);
  let type = schema.type;
  let items = "items" in schema ? schema.items : undefined;
  function merge(branches: Schema["allOf"], inheritRequired: boolean) {
    for (const branch of branches ?? []) {
      const sub = resolveComposedSchema(branch as Schema, depth + 1);
      Object.assign(properties, sub.properties);
      // 대안의 필수 속성을 전체 스키마에 적용하지 않는다.
      if (inheritRequired)
        sub.required?.forEach((name) => {
          required.add(name);
        });
      type ??= sub.type;
      if ("items" in sub) items ??= sub.items;
    }
  }
  merge(allOf, true);
  merge(oneOf, false);
  merge(anyOf, false);
  return {
    ...rest,
    ...(type ? { type } : {}),
    ...(Object.keys(properties).length ? { properties } : {}),
    ...(required.size ? { required: [...required] } : {}),
    ...(items ? { items } : {}),
  } as Schema;
}

function extractSchemaProperties(schema: Schema | undefined, depth = 0): SchemaPropertyInfo[] {
  if (!schema || depth > MAX_SCHEMA_DEPTH) return [];
  const required = new Set(schema.required);
  const fields = Object.entries(schema.properties ?? {}).map(([name, property]) =>
    fieldInfo(property as Schema, depth, { name, required: required.has(name) })
  );
  // 최상위 배열의 항목만 별도 행으로 표시한다.
  if (schema.type === "array" && schema.items)
    fields.push(fieldInfo(schema.items as Schema, depth));
  return fields;
}

function fieldInfo(
  schema: Schema,
  depth: number,
  property?: { name: string; required: boolean }
): SchemaPropertyInfo {
  const field = resolveComposedSchema(schema);
  const item =
    property && field.type === "array" && field.items
      ? resolveComposedSchema(field.items as Schema)
      : undefined;
  const nested = item ?? field;
  const result: SchemaPropertyInfo = {
    name: property?.name ?? "(items)",
    type: item ? `array<${item.type ?? "object"}>` : (field.type ?? "object"),
    format: field.format,
    required: property?.required ?? false,
    description: field.description,
  };
  if ((nested.type ?? "object") === "object" && nested.properties) {
    const children = extractSchemaProperties(nested, depth + 1);
    if (children.length) result.children = children;
  }
  return result;
}

function schemaToString(resolved: Schema | undefined): string {
  if (!resolved) return "";

  if (resolved.type === "array") {
    // items가 없거나 잘못된 경우에도 안전하게 처리
    if (!resolved.items || typeof resolved.items === "boolean") {
      return "array<unknown>";
    }
    const itemSchema = resolveComposedSchema(resolved.items as OpenAPIV3.SchemaObject);
    const itemType = itemSchema?.type ?? "object";
    return `array<${itemType}>`;
  }

  if (resolved.type === "object" || resolved.properties) {
    const propNames = Object.keys(resolved.properties ?? {});
    if (propNames.length > 0) {
      return `object { ${propNames.slice(0, 3).join(", ")}${propNames.length > 3 ? ", ..." : ""} }`;
    }
    return "object";
  }

  return resolved.type ?? "unknown";
}
