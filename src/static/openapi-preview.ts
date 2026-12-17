/// <reference lib="dom" />
import type { EndpointInfo, ParameterInfo, SchemaPropertyInfo, XlsxData } from "../models/types";
import {
  bodySection,
  endpointRows,
  parameterGroups,
  securityRows,
  tagSheets,
} from "../utils/layout";

// 문서에서 읽은 문자열은 HTML로 해석하지 않고 텍스트 노드로 추가한다.
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function renderPreview(data: XlsxData, container: HTMLElement): void {
  const nav = element("nav", "preview-tabs");
  const panels = element("div", "preview-panels");
  let active: HTMLElement[] = [];
  function tab(label: string) {
    const index = nav.childElementCount;
    const button = element("button", "preview-tab-btn", label);
    const panel = element("div", "preview-panel");
    button.dataset.panel = String(index);
    panel.id = `preview-panel-${index}`;
    function activate() {
      for (const node of active) node.classList.remove("active");
      active = [button, panel];
      for (const node of active) node.classList.add("active");
    }
    button.addEventListener("click", activate);
    nav.append(button);
    panels.append(panel);
    if (!index) activate();
    return panel;
  }

  tab("개요").append(overview(data.meta));
  if (data.securitySchemes.length) {
    const panel = tab("인증");
    for (const scheme of data.securitySchemes) {
      panel.append(
        element(
          "div",
          "endpoint-block",
          element("div", "section-title", scheme.name),
          details(securityRows(scheme))
        )
      );
    }
  }
  const list = tab("API 항목");
  if (!data.endpoints.length) list.append(element("p", "", "정의된 API 항목이 없습니다."));
  else {
    const { table, body } = grid(["메서드", "경로", "요약"]);
    for (const ep of data.endpoints) {
      const row = body.insertRow();
      for (const cell of [badge(ep.method), ep.path, ep.summary]) row.insertCell().append(cell);
    }
    list.append(table);
  }
  for (const { name, endpoints } of tagSheets(data)) {
    const panel = tab(name);
    for (const endpoint of endpoints) panel.append(endpointBlock(endpoint, data));
  }
  container.replaceChildren(element("h2", "", "미리 보기"), nav, panels);
  container.hidden = false;
}

function badge(method: string) {
  return element("span", `method-badge method-${method.toLowerCase()}`, method);
}

function grid(headers: string[] = [], className = "preview-table") {
  const table = element("table", className);
  if (headers.length) {
    const row = table.createTHead().insertRow();
    for (const title of headers) row.append(element("th", "", title));
  }
  return { table, body: table.createTBody() };
}

function details(
  rows: [string, string | Node][],
  className = "preview-table",
  headers: string[] = []
) {
  const { table, body } = grid(headers, className);
  for (const [label, value] of rows)
    body.insertRow().append(element("th", "", label), element("td", "", value));
  return table;
}

function overview({ title, version, servers, description }: XlsxData["meta"]) {
  const urls = document.createDocumentFragment();
  for (const [index, server] of servers.entries()) {
    if (index) urls.append(element("br"));
    urls.append(server.description ? `${server.url} — ${server.description}` : server.url);
  }
  const fields: [string, string | Node][] = [
    ["제목", title],
    ["버전", version],
    ["서버", urls.hasChildNodes() ? urls : "(없음)"],
    ["설명", description || "(없음)"],
  ];
  return details(fields, "preview-table", ["속성", "값"]);
}

function endpointBlock(endpoint: EndpointInfo, data: XlsxData) {
  const block = element(
    "div",
    "endpoint-block",
    element(
      "div",
      "endpoint-header",
      badge(endpoint.method),
      element("span", "endpoint-path", endpoint.path)
    )
  );
  const meta = endpointRows(endpoint, data);
  if (meta.length) block.append(details(meta, "preview-table endpoint-meta"));
  for (const { title, params } of parameterGroups(endpoint.parameters)) {
    block.append(element("div", "subsection-title", title), fieldsTable(params, true));
  }
  for (const body of [...endpoint.requestBodies, ...endpoint.responses]) {
    const { title, rows, note, samples } = bodySection(body);
    block.append(element("div", "subsection-title", title));
    if (rows.length) block.append(details(rows));
    if (note) block.append(element("p", "empty-note", note));
    if (body.properties.length) block.append(fieldsTable(body.properties, false));
    for (const sample of samples) {
      block.append(
        element("div", "sample-title", sample.title),
        element("pre", "sample-code", sample.value)
      );
    }
  }
  return block;
}

function fieldsTable(fields: ParameterInfo[] | SchemaPropertyInfo[], parameters: boolean) {
  const headers = [parameters ? "이름" : "속성명", "타입", "형식", "필수", "설명"];
  if (parameters) headers.push("예시");
  const { table, body } = grid(headers);
  function append(field: ParameterInfo | SchemaPropertyInfo, indent: string) {
    const row = body.insertRow();
    for (const value of [indent + field.name, field.type, field.format ?? ""])
      row.insertCell().append(value);
    row.append(element("td", "center", field.required ? "O" : ""));
    row.insertCell().append(field.description ?? "");
    if ("in" in field) row.insertCell().append(field.example ?? "");
    if ("children" in field)
      for (const child of field.children ?? []) append(child, `${indent}\u00a0\u00a0\u00a0\u00a0`);
  }
  for (const field of fields) append(field, "");
  return table;
}
