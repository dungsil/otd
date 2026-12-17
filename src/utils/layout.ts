import type {
  EndpointInfo,
  ParameterInfo,
  RequestBodyInfo,
  ResponseInfo,
  SecuritySchemeInfo,
  XlsxData,
} from "../models/types";
import {
  buildEndpointUrl,
  formatSampleTitle,
  isFileContentType,
  PARAMETER_TYPE_LABELS,
  PARAMETER_TYPE_ORDER,
  sanitizeSheetName,
} from "./common";

export function tagSheets(data: XlsxData) {
  const descriptions = new Map(
    data.tags.filter((t) => t.description).map((t) => [t.name, t.description])
  );
  const groups = new Map<string, EndpointInfo[]>();
  for (const endpoint of data.endpoints) {
    for (const tag of endpoint.tags.length ? endpoint.tags : ["기타"]) {
      const group = groups.get(tag) ?? [];
      group.push(endpoint);
      groups.set(tag, group);
    }
  }
  const used = new Set(["개요", "api 항목"]);
  if (data.securitySchemes.length) used.add("인증");
  return Array.from(groups, ([tag, endpoints]) => {
    const title = descriptions.get(tag) ?? tag;
    return {
      name: sanitizeSheetName(/api$/i.test(title) ? title : `${title} API`, used),
      endpoints,
    };
  });
}

export function parameterGroups(parameters: ParameterInfo[]) {
  const groups = new Map<string, ParameterInfo[]>(PARAMETER_TYPE_ORDER.map((type) => [type, []]));
  for (const param of parameters) {
    const group = groups.get(param.in) ?? [];
    group.push(param);
    groups.set(param.in, group);
  }
  return [...groups]
    .filter(([, params]) => params.length)
    .map(([type, params]) => ({
      title: PARAMETER_TYPE_LABELS[type] ?? `${type} 파라미터`,
      params,
    }));
}

export function bodySection(body: RequestBodyInfo | ResponseInfo) {
  const response = "statusCode" in body;
  const label = response ? `응답 ${body.statusCode}` : "요청";
  const title = response ? label : `요청 바디 (${body.contentType})`;
  const rows: [string, string][] = [];
  let note = "";
  if (response) {
    if (body.description) rows.push(["설명", body.description]);
    if (body.contentType) rows.push(["지원 형식", body.contentType]);
  } else if (!body.properties.length) {
    note = isFileContentType(body.contentType) ? "(첨부파일)" : "(스키마 없음)";
  }
  const samples = body.samples.map((sample) => ({
    title: formatSampleTitle(`${label} 예시`, sample),
    value: sample.value,
  }));
  return { title, rows, note, samples };
}

export function securityRows(scheme: SecuritySchemeInfo) {
  const labels = {
    apiKey: "API 키",
    http: "HTTP 인증",
    oauth2: "OAuth 2.0",
    openIdConnect: "OpenID Connect",
  };
  const rows: [string, string][] = [["유형", labels[scheme.type] ?? scheme.type]];
  if (scheme.in) rows.push(["위치", scheme.in]);
  if (scheme.parameterName) rows.push(["파라미터명", scheme.parameterName]);
  if (scheme.scheme) rows.push(["스키마", scheme.scheme]);
  if (scheme.bearerFormat) rows.push(["Bearer 형식", scheme.bearerFormat]);
  if (scheme.description) rows.push(["설명", scheme.description]);
  return rows;
}

export function endpointRows(endpoint: EndpointInfo, { meta: { servers } }: XlsxData) {
  const rows: [string, string][] = [];
  if (endpoint.summary) rows.push(["요약", endpoint.summary]);
  if (endpoint.description) rows.push(["설명", endpoint.description]);
  const descriptors = servers.map((s) => `${s.description ?? ""} ${s.url}`.toLowerCase());
  const dev = Math.max(
    0,
    descriptors.findIndex((s) => /dev|staging|local|test|qa|sandbox|개발|스테이징|테스트/.test(s))
  );
  const prod = descriptors.findIndex((s) => /prod|live|운영/.test(s));
  const used = new Set<number>();
  function add(index: number, label: string) {
    const server = servers[index];
    if (server) {
      rows.push([label, buildEndpointUrl(server.url, endpoint.path)]);
      used.add(index);
    }
  }
  add(dev, "개발 서버");
  add(prod < 0 ? (dev === 0 ? 1 : 0) : prod, "운영 서버");
  let extra = 0;
  servers.forEach(({ description }, index) => {
    if (used.has(index)) return;
    extra++;
    add(index, description ? `추가 서버 (${description})` : `추가 서버 ${extra}`);
  });
  return rows;
}
