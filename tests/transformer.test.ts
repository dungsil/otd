/**
 * Endpoint Extractor 단위 테스트
 * @module tests/transformer.test
 */

import { beforeAll, describe, expect, it } from "bun:test";
import type { OpenAPIV3 } from "openapi-types";
import { parseOpenApi } from "../src/parser/openapi-parser";
import { extractEndpoints } from "../src/transformer/endpoint-extractor";

describe("Endpoint Extractor", () => {
  let completeDoc: OpenAPIV3.Document;
  let edgeCasesDoc: OpenAPIV3.Document;

  beforeAll(async () => {
    completeDoc = (await parseOpenApi("tests/fixtures/complete.yaml")) as OpenAPIV3.Document;
    edgeCasesDoc = (await parseOpenApi("tests/fixtures/edge-cases.yaml")) as OpenAPIV3.Document;
  });

  describe("extractEndpoints", () => {
    it("XlsxData 구조를 반환해야 한다", () => {
      const result = extractEndpoints(completeDoc);

      expect(result).toBeDefined();
      expect(result.meta).toBeDefined();
      expect(result.endpoints).toBeDefined();
      expect(result.securitySchemes).toBeDefined();
    });

    it("API 메타 정보를 올바르게 추출해야 한다", () => {
      const result = extractEndpoints(completeDoc);

      expect(result.meta.title).toBe("Complete API");
      expect(result.meta.version).toBe("2.0.0");
      expect(result.meta.servers.length).toBeGreaterThan(0);
    });

    it("모든 엔드포인트를 추출해야 한다", () => {
      const result = extractEndpoints(completeDoc);

      // complete.yaml에는 여러 엔드포인트가 있음
      expect(result.endpoints.length).toBeGreaterThan(0);
    });

    it("각 엔드포인트에 필수 정보가 포함되어야 한다", () => {
      const result = extractEndpoints(completeDoc);
      const endpoint = result.endpoints[0];

      expect(endpoint).toBeDefined();
      expect(endpoint?.method).toBeDefined();
      expect(endpoint?.path).toBeDefined();
      expect(endpoint?.responses).toBeDefined();
    });

    it("HTTP 메서드가 대문자로 정규화되어야 한다", () => {
      const result = extractEndpoints(completeDoc);

      for (const endpoint of result.endpoints) {
        expect(endpoint.method).toMatch(/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/);
      }
    });

    it("메서드 부분집합과 선언 순서에 관계없이 출력 순서가 일정하다", () => {
      const order = ["GET", "POST", "PATCH", "PUT", "DELETE", "HEAD", "OPTIONS"];
      for (let mask = 0; mask < 2 ** order.length; mask++) {
        const selected = order.filter((_, i) => mask & (1 << i));
        for (const methods of [selected, [...selected].reverse()]) {
          const path = Object.fromEntries(
            methods.map((method) => [method.toLowerCase(), { responses }])
          );
          expect(extractPath(path).map((e) => e.method)).toEqual(selected);
        }
      }
    });

    it("이름 있는 예시는 단일 예시보다 우선하고 falsy 값도 보존한다", () => {
      for (const [value, text] of [
        [false, "false"],
        [0, "0"],
        [null, "null"],
        ["", ""],
        ["한글", "한글"],
        [{ id: 1 }, '{\n  "id": 1\n}'],
      ] as const) {
        for (const [media, expected] of [
          [
            { example: "ignored", examples: { key: { summary: "title", value } } },
            { name: "key", summary: "title", value: text },
          ],
          [{ example: value }, { value: text }],
        ] as const) {
          const content = { "application/json": media };
          const [ep] = extractPath({
            post: { requestBody: { content }, responses: { 200: { description: "ok", content } } },
          });
          expect(ep?.requestBodies[0]?.samples).toEqual([expected]);
          expect(ep?.responses[0]?.samples).toEqual([expected]);
        }
      }
    });

    it("쿼리 예시의 이름과 값을 URL 구분 문자와 관계없이 복원할 수 있다", () => {
      for (const name of ["tags", "a&b", "a=b", "one+two", "한글%20"]) {
        const values = ["a&b", "+=", "한 글", "", "a,b"];
        for (const explode of [true, false]) {
          const parameters = [{ name, in: "query", example: values, explode }];
          const [ep] = extractPath({ get: { parameters, responses } });
          const query = ep?.parameters[0]?.example ?? "";
          if (explode) expect(new URLSearchParams(query).getAll(name)).toEqual(values);
          else {
            const [key, list] = query.split("=");
            expect(decodeURIComponent(key ?? "")).toBe(name);
            expect(list?.split(",").map(decodeURIComponent)).toEqual(values);
          }
        }
      }
    });

    it("파라미터 정보가 추출되어야 한다", () => {
      const result = extractEndpoints(completeDoc);

      // /users endpoint has query parameters
      const usersGetEndpoint = result.endpoints.find(
        (e) => e.path === "/users" && e.method === "GET"
      );

      expect(usersGetEndpoint?.parameters.length).toBeGreaterThan(0);
    });

    it("요청 본문 정보가 추출되어야 한다", () => {
      const result = extractEndpoints(completeDoc);

      // POST /users has request body
      const usersPostEndpoint = result.endpoints.find(
        (e) => e.path === "/users" && e.method === "POST"
      );

      expect(usersPostEndpoint?.requestBodies.length).toBeGreaterThan(0);
    });

    it("응답 정보가 추출되어야 한다", () => {
      const result = extractEndpoints(completeDoc);
      const endpoint = result.endpoints[0];

      expect(endpoint?.responses.length).toBeGreaterThan(0);
      expect(endpoint?.responses[0]?.statusCode).toBeDefined();
    });

    it("태그 정보가 추출되어야 한다", () => {
      const result = extractEndpoints(completeDoc);

      const usersEndpoint = result.endpoints.find((e) => e.path === "/users");
      expect(usersEndpoint?.tags).toContain("users");
    });

    it("보안 스키마 정보가 추출되어야 한다", () => {
      const result = extractEndpoints(completeDoc);

      expect(result.securitySchemes.length).toBeGreaterThan(0);

      const apiKeyScheme = result.securitySchemes.find((s) => s.name === "ApiKeyAuth");
      expect(apiKeyScheme).toBeDefined();
      expect(apiKeyScheme?.type).toBe("apiKey");
    });
  });

  describe("중첩 스키마 지원", () => {
    it("array<object> 속성의 중첩 스키마를 children으로 추출해야 한다", () => {
      // GET /users 200 응답: array<User> - (items)가 object이며 children 있어야 함
      const result = extractEndpoints(completeDoc);
      const usersGetEndpoint = result.endpoints.find(
        (e) => e.path === "/users" && e.method === "GET"
      );

      const okResponse = usersGetEndpoint?.responses.find((r) => r.statusCode === "200");
      expect(okResponse).toBeDefined();

      // array 스키마의 (items) 속성에 children이 있어야 함
      const itemsProp = okResponse?.properties.find((p) => p.name === "(items)");
      expect(itemsProp).toBeDefined();
      expect(itemsProp?.type).toBe("object");
      expect(itemsProp?.children).toBeDefined();
      expect(itemsProp?.children?.length).toBeGreaterThan(0);

      // User 스키마의 속성이 children으로 포함되어야 함
      const childNames = itemsProp?.children?.map((c) => c.name) ?? [];
      expect(childNames).toContain("id");
      expect(childNames).toContain("email");
    });

    it("중첩 object 속성의 스키마를 children으로 추출해야 한다", () => {
      // edge-cases.yaml의 /complex/deep-nested: DeepNested 스키마
      const result = extractEndpoints(edgeCasesDoc);
      const deepNestedEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/deep-nested" && e.method === "POST"
      );

      const requestBody = deepNestedEndpoint?.requestBodies[0];
      expect(requestBody).toBeDefined();

      // level1은 object이므로 children이 있어야 함
      const level1Prop = requestBody?.properties.find((p) => p.name === "level1");
      expect(level1Prop).toBeDefined();
      expect(level1Prop?.type).toBe("object");
      expect(level1Prop?.children).toBeDefined();
      expect(level1Prop?.children?.length).toBeGreaterThan(0);

      // level2도 중첩된 children이 있어야 함
      const level2Prop = level1Prop?.children?.find((c) => c.name === "level2");
      expect(level2Prop).toBeDefined();
      expect(level2Prop?.children).toBeDefined();
    });

    it("단순 배열 속성은 children이 없어야 한다", () => {
      // Product.tags는 array<string>이므로 children이 없어야 함
      const result = extractEndpoints(completeDoc);
      const productsGetEndpoint = result.endpoints.find(
        (e) => e.path === "/products" && e.method === "GET"
      );

      const okResponse = productsGetEndpoint?.responses.find((r) => r.statusCode === "200");
      const itemsProp = okResponse?.properties.find((p) => p.name === "(items)");
      expect(itemsProp?.children).toBeDefined();

      // Product의 tags 필드는 array<string>이므로 children이 없어야 함
      const tagsProp = itemsProp?.children?.find((c) => c.name === "tags");
      expect(tagsProp).toBeDefined();
      expect(tagsProp?.type).toBe("array<string>");
      expect(tagsProp?.children).toBeUndefined();
    });

    it("응답의 중첩 스키마도 children으로 추출해야 한다", () => {
      // /complex/deep-nested 200 응답
      const result = extractEndpoints(edgeCasesDoc);
      const deepNestedEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/deep-nested" && e.method === "POST"
      );

      const okResponse = deepNestedEndpoint?.responses.find((r) => r.statusCode === "200");
      expect(okResponse).toBeDefined();

      const level1Prop = okResponse?.properties.find((p) => p.name === "level1");
      expect(level1Prop?.children).toBeDefined();
      expect(level1Prop?.children?.length).toBeGreaterThan(0);
    });

    it("allOf 스키마의 속성을 병합하여 추출해야 한다", () => {
      const result = extractEndpoints(edgeCasesDoc);
      const allOfEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/all-of" && e.method === "POST"
      );

      const requestBody = allOfEndpoint?.requestBodies[0];
      expect(requestBody).toBeDefined();
      expect(requestBody?.properties.length).toBeGreaterThan(0);

      const propNames = requestBody?.properties.map((p) => p.name) ?? [];
      expect(propNames).toContain("id");
      expect(propNames).toContain("name");
    });

    it("oneOf 스키마의 속성을 병합하여 추출해야 한다", () => {
      const result = extractEndpoints(edgeCasesDoc);
      const oneOfEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/one-of" && e.method === "POST"
      );

      const requestBody = oneOfEndpoint?.requestBodies[0];
      expect(requestBody).toBeDefined();
      expect(requestBody?.properties.length).toBeGreaterThan(0);

      const propNames = requestBody?.properties.map((p) => p.name) ?? [];
      expect(propNames).toContain("type");
      expect(propNames).toContain("meow");
      expect(propNames).toContain("bark");
    });

    it("anyOf 스키마의 속성을 병합하되 required는 무시해야 한다", () => {
      const result = extractEndpoints(edgeCasesDoc);
      const anyOfEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/any-of" && e.method === "POST"
      );

      const requestBody = anyOfEndpoint?.requestBodies[0];
      expect(requestBody).toBeDefined();
      expect(requestBody?.properties.length).toBeGreaterThan(0);

      const propNames = requestBody?.properties.map((p) => p.name) ?? [];
      expect(propNames).toContain("width");
      expect(propNames).toContain("height");
      expect(propNames).toContain("radius");

      // anyOf의 required는 병합되지 않아야 함
      const widthProp = requestBody?.properties.find((p) => p.name === "width");
      expect(widthProp?.required).toBe(false);
      const radiusProp = requestBody?.properties.find((p) => p.name === "radius");
      expect(radiusProp?.required).toBe(false);
    });

    it("allOf를 포함한 3단계 이상 중첩 스키마를 추출해야 한다", () => {
      const result = extractEndpoints(edgeCasesDoc);
      const composedEndpoint = result.endpoints.find(
        (e) => e.path === "/complex/composed-deep" && e.method === "POST"
      );

      const requestBody = composedEndpoint?.requestBodies[0];
      expect(requestBody).toBeDefined();

      // allOf에서 병합된 id 속성
      const idProp = requestBody?.properties.find((p) => p.name === "id");
      expect(idProp).toBeDefined();
      expect(idProp?.type).toBe("integer");

      // metadata → nested (allOf) → deep → value
      const metadataProp = requestBody?.properties.find((p) => p.name === "metadata");
      expect(metadataProp).toBeDefined();
      expect(metadataProp?.children).toBeDefined();

      const nestedProp = metadataProp?.children?.find((c) => c.name === "nested");
      expect(nestedProp).toBeDefined();
      expect(nestedProp?.children).toBeDefined();

      const deepProp = nestedProp?.children?.find((c) => c.name === "deep");
      expect(deepProp).toBeDefined();
      expect(deepProp?.children).toBeDefined();

      const valueProp = deepProp?.children?.find((c) => c.name === "value");
      expect(valueProp).toBeDefined();
      expect(valueProp?.type).toBe("string");
    });
  });
});

function extractPath(pathItem: OpenAPIV3.PathItemObject, path = "/orders") {
  return extractEndpoints({
    openapi: "3.0.0",
    info: { title: "Orders", version: "1.0.0" },
    paths: { [path]: pathItem },
  }).endpoints;
}

it("조합 스키마의 속성 이름과 필수 여부를 객체와 배열 안에서도 보존한다", () => {
  for (const keyword of ["allOf", "oneOf", "anyOf"]) {
    for (const name of ["id", "constructor", "__proto__", "속성"]) {
      const leaf = { type: "object", properties: { [name]: { type: "string" } }, required: [name] };
      const composed = { [keyword]: [leaf] };
      for (const nested of [composed, { type: "array", items: composed }]) {
        const schema = { type: "object", properties: { nested } } as OpenAPIV3.SchemaObject;
        const content = { "application/json": { schema, example: {} } };
        const [endpoint] = extractPath({
          post: { requestBody: { content }, responses: { 200: { description: "OK", content } } },
        });
        for (const body of [...endpoint.requestBodies, ...endpoint.responses]) {
          expect(body.properties[0]?.children).toMatchObject([
            { name, type: "string", required: keyword === "allOf" },
          ]);
        }
      }
    }
  }
});

it("구분자가 포함된 format과 description이 다른 스키마를 병합하지 않는다", () => {
  const media = (format: string, description: string): OpenAPIV3.MediaTypeObject => ({
    schema: { type: "object", properties: { field: { type: "string", format, description } } },
  });
  for (const value of ["example", "|", "한글"]) {
    const content = {
      "application/json": media("text", `${value}|0|suffix`),
      "text/plain": media(`text|0|${value}`, "suffix"),
    };
    const [endpoint] = extractPath({
      post: { requestBody: { content }, responses: { 200: { description: "OK", content } } },
    });
    expect(endpoint?.requestBodies.map((body) => body.contentType)).toEqual(Object.keys(content));
    expect(endpoint?.responses.map((body) => body.contentType)).toEqual(Object.keys(content));
  }
});

const responses = { 200: { description: "OK" } };

it("같은 요청·응답 콘텐츠는 파일을 분리하고 동일 스키마의 예시를 먼저 나온 순서로 병합한다", () => {
  for (const file of ["application/octet-stream", "multipart/form-data"]) {
    const content = {
      "application/json": { examples: { first: { value: 1 } } },
      [file]: { example: "ignored" },
      "text/plain": { examples: { first: { value: 2 }, second: { value: 3 } } },
    };
    const [endpoint] = extractPath({
      post: {
        requestBody: { content, required: true },
        responses: { 200: { description: "OK", content }, 204: { description: "Empty" } },
      },
    });
    const bodies = [
      { contentType: file, schema: "(파일)", properties: [], samples: [] },
      {
        contentType: "application/json, text/plain",
        schema: "",
        properties: [],
        samples: [
          { name: "first", value: "1" },
          { name: "second", value: "3" },
        ],
      },
    ];
    expect(endpoint?.requestBodies).toEqual(bodies.map((body) => ({ required: true, ...body })));
    expect(endpoint?.responses).toEqual([
      ...bodies.map((body) => ({ statusCode: "200", description: "OK", ...body })),
      { statusCode: "204", description: "Empty", properties: [], samples: [] },
    ]);
  }
});

it("같은 위치와 이름의 파라미터만 해당 operation에서 제자리 대체한다", () => {
  const locations = ["path", "query", "header", "cookie"];
  for (const name of ["id", "ID", "x-id"]) {
    const parameters = locations.map(
      (location): OpenAPIV3.ParameterObject => ({
        name,
        in: location,
        required: location === "path",
        description: "shared",
        schema: { type: "string" },
      })
    );
    for (const location of locations) {
      const [get, post] = extractPath(
        {
          parameters,
          get: {
            parameters: [
              { name: "limit", in: "query", schema: { type: "integer", format: "int32" } },
              {
                name,
                in: location,
                required: true,
                description: "override",
                schema: { type: "integer", format: "int64" },
              },
            ],
            responses,
          },
          post: { responses },
        },
        `/orders/{${name}}`
      );
      const shared = locations.map((place) => ({
        name,
        in: place,
        type: "string",
        description: "shared",
        required: place === "path",
      }));
      expect(post?.parameters).toMatchObject(shared);
      expect(get?.parameters).toHaveLength(5);
      expect(get?.parameters).toMatchObject([
        ...shared.map((p) =>
          p.in === location
            ? { ...p, type: "integer", format: "int64", description: "override", required: true }
            : p
        ),
        { name: "limit", in: "query", type: "integer", format: "int32" },
      ]);
    }
  }
});

it("태그의 순서와 중복을 각 operation별로 보존한다", () => {
  const names = ["users", "admin", "상품"];
  let cases: string[][] = [[]];
  for (let length = 0; length <= 3; length++) {
    for (const tags of cases) {
      const reversed = [...tags].reverse();
      const endpoints = extractPath({
        get: { tags: [...tags], responses },
        post: { tags: [...reversed], responses },
        delete: { responses },
      });
      expect(endpoints.map((e) => e.tags)).toEqual([tags, reversed, []]);
    }
    cases = cases.flatMap((tags) => names.map((name) => [...tags, name]));
  }
});
