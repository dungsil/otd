import ExcelJS from "exceljs";
import {
  AppError,
  type CliOptions,
  type EndpointInfo,
  type ParameterInfo,
  type RequestBodyInfo,
  type ResponseInfo,
  type SchemaPropertyInfo,
  type XlsxData,
} from "../models/types";
import { resolveOutputPath } from "../utils/common";
import { ErrorMessages } from "../utils/error-handler";
import {
  bodySection,
  endpointRows,
  parameterGroups,
  securityRows,
  tagSheets,
} from "../utils/layout";

type Style = Partial<ExcelJS.Style>;
const center = { vertical: "middle", horizontal: "center" } as const;
const value: Style = { alignment: { vertical: "top", wrapText: true } };
function border(edge: boolean): Partial<ExcelJS.Border> {
  return { style: edge ? "medium" : "thin" };
}
function label(background: string, color: string, alignment: Style["alignment"]): Style {
  return {
    font: { bold: true, color: { argb: color } },
    fill: { type: "pattern", pattern: "solid", fgColor: { argb: background } },
    alignment,
  };
}
const primary = label("FF4472C4", "FFFFFFFF", center);
const header = label("FFD9E2F3", "FF1F1F1F", center);
const secondary = { ...header, alignment: { vertical: "top" } } as const;
const section = { ...primary, font: { bold: true, size: 12, color: { argb: "FFFFFFFF" } } };
const colors: Record<string, string> = {
  GET: "FF28A745",
  POST: "FF007BFF",
  PUT: "FFFFC107",
  DELETE: "FFDC3545",
  PATCH: "FF6F42C1",
};

export async function writeXlsx(data: XlsxData, options: CliOptions): Promise<string> {
  const { existsSync } = await import("node:fs");
  const outputPath = resolveOutputPath(options.inputPath, options.outputPath);

  if (existsSync(outputPath) && !options.force) throw ErrorMessages.fileExists(outputPath);

  try {
    const workbook = createWorkbook(data);

    // 파일 저장
    await workbook.xlsx.writeFile(outputPath);

    return outputPath;
  } catch (error) {
    if (error instanceof AppError) throw error;

    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new AppError(
      "WRITE_ERROR",
      `출력 파일을 저장할 수 없습니다: ${outputPath}`,
      `원인: ${errorMessage}`,
      error instanceof Error ? error : undefined
    );
  }
}

export function createWorkbook(data: XlsxData): ExcelJS.Workbook {
  const book = new ExcelJS.Workbook();
  book.creator = "otd - OpenAPI To Document";
  book.created = new Date();
  const overview = new Sheet(book, "개요", [3, 15, 100]);
  overview.line(["속성", "값"], primary);
  const { title, version, servers, description } = data.meta;
  const urls = servers
    .map((s) => (s.description ? `${s.url} - ${s.description}` : s.url))
    .join("\n");
  for (const pair of [
    ["제목", title],
    ["버전", version],
    ["서버", urls],
    ["설명", description],
  ]) {
    overview.line(pair, { ...primary, alignment: { vertical: "top" } }, value);
  }
  overview.outline(2);
  if (data.securitySchemes.length) {
    const auth = new Sheet(book, "인증", [3, 15, 40]);
    for (const scheme of data.securitySchemes) {
      const start = auth.row;
      auth.line([scheme.name], { ...section, alignment: { vertical: "middle" } });
      for (const pair of securityRows(scheme))
        auth.line(pair, label("FFF2F5FB", "FF1F1F1F", { vertical: "top" }), value);
      auth.outline(start);
      auth.row += 2;
    }
  }
  const list = new Sheet(book, "API 항목", [3, 10, 35, 50]);
  list.line(["메서드", "경로", "요약"], primary);
  for (const { method, path, summary } of data.endpoints) {
    list.line(
      [method, path, summary],
      label(colors[method] ?? "FF6C757D", "FFFFFFFF", { horizontal: "center" }),
      value
    );
  }
  list.outline(2);
  for (const { name, endpoints } of tagSheets(data)) {
    const sheet = new Sheet(book, name, [3, 15, 20, 12, 8, 40, 25]);
    for (const endpoint of endpoints) sheet.endpoint(endpoint, data);
  }
  return book;
}

// Each line advances the cursor and merges only its final cell to the right edge.
class Sheet {
  row = 2;
  private readonly sheet: ExcelJS.Worksheet;
  private readonly last: number;
  constructor(book: ExcelJS.Workbook, name: string, widths: number[]) {
    this.sheet = book.addWorksheet(name);
    this.sheet.columns = widths.map((width) => ({ width }));
    this.last = widths.length;
  }

  line(values: (string | null)[], first: Style, rest = first) {
    const row = this.sheet.getRow(this.row++);
    values.forEach((text, i) => {
      const cell = row.getCell(i + 2);
      cell.value = text;
      cell.style = { ...(i ? rest : first) };
    });
    const start = values.length + 1;
    if (start < this.last) this.merge(row.number, start);
    return row;
  }

  // ExcelJS 4 scans every previous range for intersections. Our horizontal
  // ranges occupy distinct rows. Keep its range construction and restore the
  // complete index for serialization, unmerge and subsequent user edits.
  private merge(row: number, start: number) {
    const sheet = this.sheet as ExcelJS.Worksheet & { _merges?: Record<string, unknown> };
    const index = sheet._merges;
    if (!index || Object.getPrototypeOf(index) !== Object.prototype) {
      sheet.mergeCells(row, start, row, this.last);
      return;
    }
    sheet._merges = {};
    try {
      sheet.mergeCells(row, start, row, this.last);
      Object.assign(index, sheet._merges);
    } finally {
      sheet._merges = index;
    }
  }

  outline(start: number) {
    for (let i = start; i < this.row; i++) {
      const row = this.sheet.getRow(i);
      const right = row.getCell(this.last).master;
      for (let col = 2; col <= this.last; col++) {
        const cell = row.getCell(col);
        if (cell.master !== cell) continue;
        cell.border = {
          top: border(i === start),
          left: border(col === 2),
          bottom: border(i === this.row - 1),
          right: border(cell === right),
        };
      }
    }
  }

  endpoint(endpoint: EndpointInfo, data: XlsxData) {
    const start = this.row;
    const row = this.line(["메서드", endpoint.method, "엔드포인트", endpoint.path], primary, value);
    row.getCell(4).style = { ...primary };
    for (const pair of endpointRows(endpoint, data)) this.line(pair, primary, value);
    for (const { title, params } of parameterGroups(endpoint.parameters)) {
      this.line([title], section);
      this.line(["이름", "타입", "형식", "필수", "설명", "예시"], header);
      for (const param of params) this.field(param, 0, param.example ?? "");
      this.row += 3;
    }
    const bodies = [...endpoint.requestBodies, ...endpoint.responses];
    for (const [index, body] of bodies.entries()) {
      this.body(body);
      if (!body.samples.length && index < bodies.length - 1) this.row += 3;
    }
    this.outline(start);
    this.row += 3;
  }

  private body(body: RequestBodyInfo | ResponseInfo) {
    const { title, rows, note, samples } = bodySection(body);
    this.line([title], section);
    for (const pair of rows) this.line(pair, secondary, value);
    if (note) this.line([note], value);
    if (body.properties.length) {
      this.line(["속성명", "타입", "형식", "필수", "설명", null], header);
      for (const prop of body.properties) this.field(prop, 0);
      this.row += 3;
    }
    for (const sample of samples) {
      this.line([sample.title], header);
      this.line([sample.value], value).height = sample.value.split("\n").length * 18 + 5;
    }
  }

  private field(
    field: ParameterInfo | SchemaPropertyInfo,
    depth: number,
    example: string | null = null
  ) {
    const row = this.line(
      [
        "  ".repeat(depth) + field.name,
        field.type,
        field.format ?? "",
        field.required ? "O" : "",
        field.description ?? "",
        example,
      ],
      value
    );
    row.getCell(5).alignment = example === null ? { ...value.alignment, ...center } : center;
    if ("children" in field && field.children)
      for (const child of field.children) this.field(child, depth + 1);
  }
}
