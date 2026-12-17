/// <reference lib="dom" />
import "./buffer-polyfill";
import SwaggerParser from "@apidevtools/swagger-parser";
import jsYaml from "js-yaml";
import type { OpenAPI } from "openapi-types";
import { validateOpenApiDocument } from "../parser/validate";
import { extractEndpoints } from "../transformer/endpoint-extractor";
import { getFileNameWithoutExt } from "../utils/common";
import { createWorkbook } from "../writer/xlsx-writer";
import { renderPreview } from "./openapi-preview";

const sourceInput = getElement<HTMLInputElement>("sourceFile");
const sourceText = getElement<HTMLTextAreaElement>("sourceText");
const sourceUrl = getElement<HTMLInputElement>("sourceUrl");
const statusText = getElement("status");
const preview = getElement("preview");
let sourceName = "openapi";
let baseUrl: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let current = new AbortController();

// 새 입력은 즉시 이전 미리 보기를 무효화한다. 다운로드는 별도 입력 사본을 사용한다.
function beginUpdate() {
  clearTimeout(timer);
  current.abort();
  current = new AbortController();
  return current.signal;
}

sourceInput.addEventListener("change", () => {
  const file = sourceInput.files?.[0];
  if (file) void load(file);
});
sourceText.addEventListener("input", () => {
  if (!sourceInput.files?.[0] && !sourceUrl.value.trim()) sourceName = "openapi";
  const signal = beginUpdate();
  timer = setTimeout(() => update(signal), 300);
});
sourceUrl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    loadFromUrl();
  }
});
getElement("loadUrlBtn").addEventListener("click", loadFromUrl);
getElement("convertBtn").addEventListener("click", () =>
  update(beginUpdate(), `${sourceName || "openapi"}.xlsx`)
);

const params = new URLSearchParams(location.search);
sourceUrl.value = params.get("url")?.trim() ?? "";
const content = params.get("content");
if (content !== null) {
  sourceText.value = content;
  void update(current.signal);
} else if (sourceUrl.value) loadFromUrl();

function loadFromUrl() {
  const raw = sourceUrl.value.trim();
  if (!raw) return setStatus("OpenAPI 문서 URL을 입력하세요.", true);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return setStatus("올바른 URL 형식이 아닙니다.", true);
  }
  if (!/^https?:$/.test(url.protocol)) return setStatus("HTTP 또는 HTTPS URL만 지원합니다.", true);
  void load(url);
}

async function load(source: File | URL) {
  const signal = beginUpdate();
  const remote = source instanceof URL;
  if (remote) {
    resetPreview();
    setStatus("URL에서 OpenAPI 문서를 불러오는 중...");
  }
  try {
    const raw = remote ? await fetchText(source.href, signal) : await source.text();
    if (signal.aborted) return;
    sourceText.value = raw;
    baseUrl = remote ? source.href : undefined;
    const name = remote ? source.pathname.split("/").filter(Boolean).pop() : source.name;
    sourceName = name ? getFileNameWithoutExt(name) : "openapi";
  } catch (error) {
    if (!signal.aborted) fail(remote ? "URL 로드 오류" : "파일 로드 오류", error);
    return;
  }
  await update(signal);
}

async function update(signal: AbortSignal, fileName?: string) {
  if (signal.aborted) return;
  const download = fileName !== undefined;
  const action = download ? "변환" : "미리 보기 업데이트";
  const raw = sourceText.value.trim();
  if (download || !raw) resetPreview();
  if (!raw) return setStatus(download ? "오류: OpenAPI 문서 내용을 입력하세요." : "", download);
  setStatus(download ? "OpenAPI 문서 파싱 중..." : "미리 보기 업데이트 중...");
  try {
    const count = await convert(raw, signal, fileName);
    if (!signal.aborted) setStatus(`${action} 완료: ${count}개 API 항목`);
  } catch (error) {
    if (!signal.aborted) fail(download ? "오류" : "미리 보기 오류", error);
  }
}

async function convert(raw: string, signal: AbortSignal, fileName?: string) {
  const document = await parse(raw, baseUrl, fileName ? undefined : signal);
  if (signal.aborted && !fileName) return;
  const data = extractEndpoints(validateOpenApiDocument(document));
  if (!signal.aborted) renderPreview(data, preview);
  if (fileName) {
    if (!signal.aborted) setStatus("엑셀 파일 생성 중...");
    downloadXlsx(await createWorkbook(data).xlsx.writeBuffer(), fileName);
  }
  return data.endpoints.length;
}

async function fetchText(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
  return response.text();
}

function parse(raw: string, url?: string, signal?: AbortSignal) {
  if (!url) return SwaggerParser.dereference(jsYaml.load(raw) as OpenAPI.Document);
  return SwaggerParser.dereference(url, {
    resolve: {
      http: {
        order: 1,
        canRead: /^https?:\/\//i,
        async read(file: SwaggerParser.FileInfo) {
          return file.url === url ? raw : fetchText(file.url, signal);
        },
      },
    },
  });
}

function downloadXlsx(data: unknown, fileName: string): void {
  const blob = new Blob([data as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function resetPreview() {
  preview.hidden = true;
  preview.replaceChildren();
}

function fail(label: string, error: unknown) {
  resetPreview();
  setStatus(`${label}: ${error instanceof Error ? error.message : String(error)}`, true);
}

function setStatus(message: string, isError = false) {
  statusText.textContent = message;
  statusText.className = isError ? "error" : "";
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`필수 DOM 요소를 찾을 수 없습니다: #${id}`);
  return element as T;
}
