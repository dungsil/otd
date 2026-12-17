/**
 * XLSX Writer 단위 테스트
 * @module tests/writer.test
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, unlinkSync } from "node:fs";
import ExcelJS from "exceljs";
import type { OpenAPIV3 } from "openapi-types";
import type { CliOptions, XlsxData } from "../src/models/types";
import { parseOpenApi } from "../src/parser/openapi-parser";
import { extractEndpoints } from "../src/transformer/endpoint-extractor";
import { createWorkbook, writeXlsx } from "../src/writer/xlsx-writer";

describe("XLSX Writer", () => {
  let xlsxData: XlsxData;
  const testOutputPath = "tests/fixtures/test-output.xlsx";

  beforeAll(async () => {
    const doc = (await parseOpenApi("tests/fixtures/complete.yaml")) as OpenAPIV3.Document;
    xlsxData = extractEndpoints(doc);
  });

  afterAll(() => {
    // 테스트 출력 파일 정리
    if (existsSync(testOutputPath)) {
      unlinkSync(testOutputPath);
    }
  });

  describe("writeXlsx", () => {
    it("XLSX 파일을 생성해야 한다", async () => {
      const options: CliOptions = {
        inputPath: "tests/fixtures/complete.yaml",
        outputPath: testOutputPath,
        force: true,
        help: false,
        version: false,
      };

      const result = await writeXlsx(xlsxData, options);

      expect(result).toBe(testOutputPath);
      expect(existsSync(testOutputPath)).toBe(true);
    });

    it("생성된 파일이 유효한 XLSX 형식이어야 한다", async () => {
      const options: CliOptions = {
        inputPath: "tests/fixtures/complete.yaml",
        outputPath: testOutputPath,
        force: true,
        help: false,
        version: false,
      };

      await writeXlsx(xlsxData, options);

      // 파일이 존재하고 크기가 0보다 큰지 확인
      const file = Bun.file(testOutputPath);
      expect(await file.exists()).toBe(true);
      expect(file.size).toBeGreaterThan(0);
    });

    it("인증 스키마가 없으면 인증 시트를 생성하지 않아야 한다", () => {
      const workbook = createWorkbook({
        ...xlsxData,
        securitySchemes: [],
      });

      const sheetNames = workbook.worksheets.map((worksheet) => worksheet.name);

      expect(sheetNames).toContain("개요");
      expect(sheetNames).not.toContain("인증");
      expect(sheetNames).toContain("API 항목");
    });

    it("기존 파일이 있고 force가 false면 오류를 던져야 한다", async () => {
      // 먼저 파일 생성
      const options: CliOptions = {
        inputPath: "tests/fixtures/complete.yaml",
        outputPath: testOutputPath,
        force: true,
        help: false,
        version: false,
      };
      await writeXlsx(xlsxData, options);

      // force: false로 다시 시도
      const optionsNoForce: CliOptions = {
        ...options,
        force: false,
      };

      await expect(writeXlsx(xlsxData, optionsNoForce)).rejects.toThrow();
    });
  });

  describe("createTagSheets with sanitization", () => {
    it("금지 문자가 포함된 태그명을 정리하고 중복을 구분해야 한다", async () => {
      const doc = (await parseOpenApi("tests/fixtures/edge-cases.yaml")) as OpenAPIV3.Document;
      const data = extractEndpoints(doc);
      data.tags = data.tags.map((tag) =>
        tag.name === "users:admin" || tag.name === "users/admin" ? { name: tag.name } : tag
      );

      const workbook = createWorkbook(data);
      const sheetNames = workbook.worksheets.map((worksheet) => worksheet.name);

      expect(sheetNames).toContain("users admin API");
      expect(sheetNames).toContain("users admin API (2)");
    });

    it("31자가 같은 접두사의 시트명을 번호 접미사로 구분해야 한다", async () => {
      const doc = (await parseOpenApi("tests/fixtures/edge-cases.yaml")) as OpenAPIV3.Document;
      const data = extractEndpoints(doc);
      const prefix = "A".repeat(31);
      data.tags = data.tags.map((tag) => {
        if (tag.name === "VeryLongTagNameThirtyCharsAAAA") {
          return { ...tag, description: `${prefix}A` };
        }
        if (tag.name === "VeryLongTagNameThirtyCharsBBBB") {
          return { ...tag, description: `${prefix}B` };
        }
        return tag;
      });

      const workbook = createWorkbook(data);
      const sheetNames = workbook.worksheets.map((worksheet) => worksheet.name);

      expect(sheetNames).toContain(prefix);
      expect(sheetNames).toContain(`${"A".repeat(27)} (2)`);
    });
  });
  describe("createTagSheets with multiple tags", () => {
    it("centers required markers in request and response properties at every displayed depth", () => {
      for (const required of [true, false]) {
        const leaf = { name: "leaf", type: "string", required };
        const properties = [{ name: "parent", type: "object", required, children: [leaf] }];
        const content = {
          properties,
          samples: [],
          schema: "object",
          contentType: "application/json",
        };
        const endpoints = [
          {
            ...xlsxData.endpoints[0],
            tags: ["test"],
            parameters: [],
            requestBodies: [{ ...content, required }],
            responses: [{ ...content, statusCode: "200", description: "OK" }],
          },
        ];
        const sheet = createWorkbook({ ...xlsxData, endpoints }).getWorksheet("test API");
        const fields: string[] = [];
        sheet?.eachRow((row) => {
          const field = row.getCell(2).text;
          if (field !== "parent" && field !== "  leaf") return;
          fields.push(field);
          expect(row.getCell(5).alignment.vertical).toBe("middle");
          expect(row.getCell(5).text).toBe(required ? "O" : "");
        });
        expect(fields).toEqual(["parent", "  leaf", "parent", "  leaf"]);
      }
    });
    it("preserves tag membership, borders and required alignment on round trip", async () => {
      const tags = ["a", "b", "c"];
      const endpoints = Array.from({ length: 8 }, (_, mask) => ({
        method: "GET" as const,
        path: `/item/${mask}`,
        tags: tags.filter((_, bit) => mask & (1 << bit)),
        parameters: [
          { name: "flag", type: "boolean", required: !!(mask & 1), in: "query" as const },
        ],
        requestBodies: [],
        responses: [],
        description: "",
        summary: "",
      }));
      const book = createWorkbook({
        ...xlsxData,
        meta: { ...xlsxData.meta, servers: [] },
        tags: [],
        endpoints,
      });
      const saved = await new ExcelJS.Workbook().xlsx.load(await book.xlsx.writeBuffer());
      for (const tag of [...tags, "기타"]) {
        const sheet = saved.getWorksheet(`${tag} API`);
        if (!sheet) throw new Error(`Missing sheet for ${tag}`);
        const paths: string[] = [];
        sheet.eachRow((row) => {
          if (row.getCell(2).value !== "메서드") return;
          paths.push(row.getCell(5).text);
          expect(row.getCell(7).master.address).toBe(`E${row.number}`);
          expect(row.getCell(2).border.left.style).toBe("medium");
          expect(row.getCell(5).border.right.style).toBe("medium");
          expect(row.getCell(3).border.top.style).toBe("medium");
          expect(sheet.getCell(row.number + 3, 5).alignment.vertical).toBe("middle");
          expect(sheet.getCell(row.number + 6, 2).border.bottom.style).toBe("medium");
        });
        expect(paths).toEqual(
          endpoints
            .filter((e) => (tag === "기타" ? !e.tags.length : e.tags.includes(tag)))
            .map((e) => e.path)
        );
        const original = book.getWorksheet(sheet.name);
        if (!original) throw new Error(`Missing original for ${tag}`);
        original.unMergeCells("E2:G2");
        expect(original.getCell("G2").isMerged).toBe(false);
      }
    });
    it("두 태그 시트 모두에 다중 태그 엔드포인트를 포함해야 한다", () => {
      const workbook = createWorkbook(extractEndpoints(buildMultiTagDoc()));

      for (const sheetName of ["users API", "admin API"]) {
        const sheet = workbook.getWorksheet(sheetName);
        expect(sheet).toBeDefined();
        let containsPath = false;
        sheet?.eachRow((row) => {
          if (row.getCell(5).value === "/multi-tag") containsPath = true;
        });
        expect(containsPath).toBe(true);
      }
    });

    it("세 태그 시트 모두에 다중 태그 엔드포인트를 포함해야 한다", () => {
      const workbook = createWorkbook(extractEndpoints(buildMultiTagDoc()));

      for (const sheetName of ["users API", "admin API", "products API"]) {
        const sheet = workbook.getWorksheet(sheetName);
        expect(sheet).toBeDefined();
        let containsPath = false;
        sheet?.eachRow((row) => {
          if (row.getCell(5).value === "/multi-tag") containsPath = true;
        });
        expect(containsPath).toBe(true);
      }
    });
  });
});

function buildMultiTagDoc(): OpenAPIV3.Document {
  return {
    openapi: "3.0.0",
    info: { title: "Multi-tag API", version: "1.0.0" },
    paths: {
      "/multi-tag": {
        get: {
          tags: ["users", "admin"],
          responses: { "200": { description: "성공" } },
        },
        post: {
          tags: ["users", "admin", "products"],
          responses: { "201": { description: "생성됨" } },
        },
      },
    },
  };
}
