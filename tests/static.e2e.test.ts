/**
 * 정적 HTML 변환기 E2E 테스트
 * @module tests/static.e2e.test
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";
import ExcelJS from "exceljs";
import type { Browser } from "playwright";
import { chromium } from "playwright";

type Fixture =
  | {
      name: string;
      expectedEndpoints: number;
      shouldError: false;
      expectedTitle: string;
      expectedFirstEndpoint: { method: string; path: string } | null;
      expectedAuthSheet: boolean;
    }
  | {
      name: string;
      expectedEndpoints: null;
      shouldError: true;
      expectedError: string;
    };

const FIXTURES: Fixture[] = [
  {
    name: "minimal.yaml",
    expectedEndpoints: 1,
    shouldError: false,
    expectedTitle: "Minimal API",
    expectedFirstEndpoint: { method: "GET", path: "/health" },
    expectedAuthSheet: false,
  },
  {
    name: "complete.yaml",
    expectedEndpoints: 16,
    shouldError: false,
    expectedTitle: "Complete API",
    expectedFirstEndpoint: { method: "GET", path: "/users" },
    expectedAuthSheet: true,
  },
  {
    name: "edge-cases.yaml",
    expectedEndpoints: 26,
    shouldError: false,
    expectedTitle: "Edge Cases API",
    expectedFirstEndpoint: { method: "GET", path: "/" },
    expectedAuthSheet: true,
  },
  {
    name: "empty-paths.yaml",
    expectedEndpoints: 0,
    shouldError: false,
    expectedTitle: "Empty Paths API",
    expectedFirstEndpoint: null,
    expectedAuthSheet: false,
  },
  {
    name: "no-paths.yaml",
    expectedEndpoints: 0,
    shouldError: false,
    expectedTitle: "No Paths API",
    expectedFirstEndpoint: null,
    expectedAuthSheet: false,
  },
  {
    name: "large-100-endpoints.yaml",
    expectedEndpoints: 93,
    shouldError: false,
    expectedTitle: "Large API (100 Endpoints)",
    expectedFirstEndpoint: { method: "GET", path: "/users" },
    expectedAuthSheet: true,
  },
  { name: "swagger-v2.yaml", expectedEndpoints: null, shouldError: true, expectedError: "v2" },
];

describe("Static HTML Converter E2E", () => {
  const testOutputs: string[] = [];
  let browser: Browser;
  let server: ReturnType<typeof Bun.serve>;
  let baseUrl: string;

  beforeAll(async () => {
    // 정적 파일 변경사항이 E2E 테스트에 항상 반영되도록 먼저 빌드
    await $`bun run build`.quiet();

    // dist 디렉토리를 정적으로 서빙하는 로컬 HTTP 서버 시작
    server = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
        const baseDir = pathname.startsWith("/fixtures/") ? "tests" : "dist";
        const fullPath = join(process.cwd(), baseDir, pathname);
        const file = Bun.file(fullPath);
        return new Response(file);
      },
    });

    baseUrl = `http://localhost:${server.port}`;

    // 헤드리스 브라우저 실행
    browser = await chromium.launch({ headless: true });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    server.stop();
    testOutputs.forEach((path) => {
      if (existsSync(path)) unlinkSync(path);
    });
  });

  for (const fixture of FIXTURES) {
    if (fixture.shouldError) {
      it(`${fixture.name}: 오류 메시지를 표시해야 한다`, async () => {
        const context = await browser.newContext();
        const page = await context.newPage();

        try {
          await page.goto(baseUrl);

          const content = readFileSync(
            join(process.cwd(), "tests/fixtures", fixture.name),
            "utf-8"
          );

          await page.fill("#sourceText", content);
          await page.click("#convertBtn");

          await page.waitForFunction(
            () => {
              const el = document.getElementById("status");
              return el?.textContent?.startsWith("오류");
            },
            { timeout: 30_000 }
          );

          const status = await page.textContent("#status");
          expect(status).toContain("오류");
          expect(status).toContain(fixture.expectedError);
        } finally {
          await context.close();
        }
      }, 60_000);
    } else {
      it(`${fixture.name}: XLSX 변환에 성공해야 한다`, async () => {
        const context = await browser.newContext({ acceptDownloads: true });
        const page = await context.newPage();

        try {
          await page.goto(baseUrl);

          const content = readFileSync(
            join(process.cwd(), "tests/fixtures", fixture.name),
            "utf-8"
          );

          await page.fill("#sourceText", content);

          // 다운로드와 버튼 클릭을 동시에 대기
          const [download] = await Promise.all([
            page.waitForEvent("download", { timeout: 60_000 }),
            page.click("#convertBtn"),
          ]);

          // 변환 완료 상태 대기
          await page.waitForFunction(
            () => {
              const el = document.getElementById("status");
              return el?.textContent?.startsWith("변환 완료");
            },
            { timeout: 60_000 }
          );

          const status = await page.textContent("#status");
          expect(status).toContain("변환 완료");
          expect(status).toContain(`${fixture.expectedEndpoints}개`);

          // 다운로드된 파일 검증
          expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
          const downloadPath = await download.path();
          expect(downloadPath).not.toBeNull();
          if (downloadPath !== null) {
            await verifyXlsx(downloadPath, fixture);
          }

          // 미리 보기 렌더링 검증
          await verifyPreview(page, fixture);
        } finally {
          await context.close();
        }
      }, 120_000);
    }
  }

  it("입력 내용 변경만으로 미리 보기를 즉시 갱신해야 한다", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);

      await page.fill("#sourceText", buildInlineOpenApi("첫 번째 API", "/first"));
      await page.waitForFunction(() => document.getElementById("preview")?.hidden === false, {
        timeout: 30_000,
      });
      await expectPreviewPath(page, "/first");

      await page.fill("#sourceText", buildInlineOpenApi("두 번째 API", "/second"));
      await expectPreviewPath(page, "/second");
    } finally {
      await context.close();
    }
  }, 60_000);

  it("미리 보기 탭이 많아지면 가로 스크롤을 사용해야 한다", async () => {
    const context = await browser.newContext({ viewport: { width: 520, height: 720 } });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);
      await page.fill("#sourceText", buildTaggedOpenApi(12));
      await expectPreviewPath(page, "/tag-1");

      const transitions = await page.evaluate(() => {
        const buttons = Array.from(
          document.querySelectorAll<HTMLButtonElement>(".preview-tab-btn")
        );
        const states = [];
        for (const button of [...buttons, ...buttons.reverse()]) {
          button.click();
          states.push({
            selected: button.classList.contains("active"),
            count: document.querySelectorAll(".preview-tab-btn.active").length,
            matched:
              document.querySelector(".preview-panel.active")?.id ===
              `preview-panel-${button.dataset.panel}`,
            panels: document.querySelectorAll(".preview-panel.active").length,
          });
        }
        return states;
      });
      expect(transitions.length).toBeGreaterThanOrEqual(24);
      for (const state of transitions)
        expect(state).toEqual({ selected: true, count: 1, matched: true, panels: 1 });

      const tabLayout = await page.evaluate(() => {
        const tabs = document.querySelector(".preview-tabs");
        const firstButton = document.querySelector(".preview-tab-btn");
        if (!(tabs instanceof HTMLElement) || !(firstButton instanceof HTMLElement)) return null;
        const style = getComputedStyle(tabs);
        const buttonStyle = getComputedStyle(firstButton);
        return {
          flexWrap: style.flexWrap,
          overflowX: style.overflowX,
          scrollWidth: tabs.scrollWidth,
          clientWidth: tabs.clientWidth,
          buttonFlexShrink: buttonStyle.flexShrink,
        };
      });

      expect(tabLayout).not.toBeNull();
      expect(tabLayout?.flexWrap).toBe("nowrap");
      expect(tabLayout?.overflowX).toBe("auto");
      expect(tabLayout?.scrollWidth).toBeGreaterThan(tabLayout?.clientWidth ?? 0);
      expect(tabLayout?.buttonFlexShrink).toBe("0");
    } finally {
      await context.close();
    }
  }, 60_000);

  it("content 쿼리 스트링으로 직접 입력 내용을 프리셋하고 미리 보기를 갱신해야 한다", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      const content = buildInlineOpenApi("쿼리 프리셋 API", "/preset-content");
      await page.goto(`${baseUrl}/?content=${encodeURIComponent(content)}`);

      await expectPreviewPath(page, "/preset-content");
      const textValue = await page.inputValue("#sourceText");
      expect(textValue).toBe(content);
    } finally {
      await context.close();
    }
  }, 60_000);

  it("content 쿼리 스트링의 추가 서버 설명 HTML을 실행 가능한 마크업으로 렌더링하지 않아야 한다", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      const descriptions = ["img", "span", "strong"].map(
        (tag) => `<${tag} src=x onerror="window.__otdXss=1">'&amp;`
      );
      const content = buildInlineOpenApiWithServers(descriptions, "/safe-server-description");
      await page.goto(`${baseUrl}/?content=${encodeURIComponent(content)}`);
      await expectPreviewPath(page, "/safe-server-description");

      const result = await page.evaluate(() => {
        const preview = document.getElementById("preview");
        return {
          executed: (window as Window & { __otdXss?: number }).__otdXss === 1,
          imageCount: preview?.querySelectorAll("img").length ?? 0,
          labels: Array.from(
            document.querySelectorAll(".endpoint-meta th"),
            (th) => th.textContent
          ),
        };
      });

      expect(result.executed).toBe(false);
      expect(result.imageCount).toBe(0);
      for (const description of descriptions) {
        expect(result.labels).toContain(`추가 서버 (${description})`);
      }
    } finally {
      await context.close();
    }
  }, 60_000);

  it("url 쿼리 스트링으로 URL 입력값을 프리셋하고 문서를 불러와야 한다", async () => {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    try {
      const presetUrl = `${baseUrl}/fixtures/minimal.yaml`;
      await page.goto(`${baseUrl}/?url=${encodeURIComponent(presetUrl)}`);

      await expectPreviewPath(page, "/health");
      expect(await page.inputValue("#sourceUrl")).toBe(presetUrl);

      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.click("#convertBtn"),
      ]);
      expect(download.suggestedFilename()).toBe("minimal.xlsx");
    } finally {
      await context.close();
    }
  }, 60_000);

  for (const status of [200, 404]) {
    it(`늦게 도착한 HTTP ${status} 응답이 최신 입력을 바꾸지 않는다`, async () => {
      const page = await browser.newPage();
      try {
        await page.goto(baseUrl);
        // 응답 완료 순서를 제어한다. 요청 취소를 무시하는 전송 계층도 재현한다.
        await page.evaluate(() => {
          const fetch = window.fetch;
          window.fetch = (url, options) =>
            String(url).endsWith("/slow.yaml")
              ? new Promise<Response>((resolve) => {
                  window.addEventListener(
                    "release",
                    (e) =>
                      resolve(
                        new Response((e as CustomEvent).detail.body, {
                          status: (e as CustomEvent).detail.status,
                        })
                      ),
                    { once: true }
                  );
                })
              : fetch(url, options);
        });
        await page.fill("#sourceUrl", `${baseUrl}/slow.yaml`);
        await page.click("#loadUrlBtn");
        const latest = buildInlineOpenApi("최신", "/latest");
        await page.fill("#sourceText", latest);
        await expectPreviewPath(page, "/latest");
        await page.evaluate(
          (detail) => {
            window.dispatchEvent(new CustomEvent("release", { detail }));
          },
          { body: buildInlineOpenApi("이전", "/old"), status }
        );
        expect(await page.inputValue("#sourceText")).toBe(latest);
        expect(await page.locator(".endpoint-path").allTextContents()).toEqual(["/latest"]);
        expect(await page.textContent("#status")).toContain("미리 보기 업데이트 완료");
      } finally {
        await page.close();
      }
    }, 15_000);
  }

  it("변환 도중 다른 파일을 열어도 다운로드는 클릭한 문서의 이름과 내용을 유지한다", async () => {
    const page = await browser.newPage({ acceptDownloads: true });
    try {
      await page.goto(baseUrl);
      await page.fill("#sourceUrl", `${baseUrl}/fixtures/minimal.yaml`);
      await page.click("#loadUrlBtn");
      await expectPreviewPath(page, "/health");
      const pending = page.waitForEvent("request", (request) =>
        request.url().endsWith("/held.json")
      );
      const gate = Promise.withResolvers<void>();
      await page.route("**/held.json", async (route) => {
        await gate.promise;
        await route.fulfill({ json: { get: { responses: { 200: { description: "OK" } } } } });
      });
      const doc = {
        openapi: "3.0.0",
        info: { title: "original", version: "1" },
        paths: { "/exported": { $ref: "./held.json" } },
      };
      await page.evaluate((raw) => {
        const text = document.querySelector<HTMLTextAreaElement>("#sourceText");
        if (text) text.value = raw;
        document.querySelector<HTMLButtonElement>("#convertBtn")?.click();
      }, JSON.stringify(doc));
      await pending;
      await page.setInputFiles("#sourceFile", {
        name: "latest.json",
        mimeType: "application/json",
        buffer: Buffer.from(buildInlineOpenApi("최신", "/latest")),
      });
      await expectPreviewPath(page, "/latest");
      const download = page.waitForEvent("download");
      gate.resolve();
      const file = await download;
      expect(file.suggestedFilename()).toBe("minimal.xlsx");
      const book = await new ExcelJS.Workbook().xlsx.readFile(await file.path());
      expect(book.getWorksheet("API 항목")?.getCell("C3").text).toBe("/exported");
      expect(await page.locator(".endpoint-path").allTextContents()).toEqual(["/latest"]);
    } finally {
      await page.close();
    }
  }, 30000);

  it("URL로 불러온 내용을 수정해도 원본 기반 XLSX 파일명을 유지해야 한다", async () => {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);
      await page.fill("#sourceUrl", `${baseUrl}/fixtures/minimal.yaml`);
      await page.click("#loadUrlBtn");
      await expectPreviewPath(page, "/health");

      await page.fill("#sourceText", buildInlineOpenApi("수정된 API", "/edited-url"));
      await expectPreviewPath(page, "/edited-url");

      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.click("#convertBtn"),
      ]);
      expect(download.suggestedFilename()).toBe("minimal.xlsx");
    } finally {
      await context.close();
    }
  }, 60_000);

  it("URL 입력으로 OpenAPI 문서를 불러와 미리 보기와 XLSX 파일명을 갱신해야 한다", async () => {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);
      await page.fill("#sourceUrl", `${baseUrl}/fixtures/minimal.yaml`);
      await page.click("#loadUrlBtn");

      await expectPreviewPath(page, "/health");
      const status = await page.textContent("#status");
      expect(status).toContain("미리 보기 업데이트 완료");

      const textValue = await page.inputValue("#sourceText");
      expect(textValue).toContain("Minimal API");

      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.click("#convertBtn"),
      ]);
      expect(download.suggestedFilename()).toBe("minimal.xlsx");
    } finally {
      await context.close();
    }
  }, 60_000);

  it("URL로 불러온 문서의 상대 $ref를 해석하여 미리 보기와 XLSX를 생성해야 한다", async () => {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);
      await page.fill("#sourceUrl", `${baseUrl}/fixtures/ref-main.yaml`);
      await page.click("#loadUrlBtn");

      await expectPreviewPath(page, "/users");

      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.click("#convertBtn"),
      ]);
      expect(download.suggestedFilename()).toBe("ref-main.xlsx");

      const filePath = "tests/fixtures/e2e-relative-ref-output.xlsx";
      await download.saveAs(filePath);
      testOutputs.push(filePath);

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(filePath);
      const overviewSheet = workbook.getWorksheet("개요");
      expect(overviewSheet).toBeDefined();
      if (overviewSheet) {
        expect(overviewSheet.getCell("C3").value).toBe("Relative Ref Test API");
      }
    } finally {
      await context.close();
    }
  }, 60_000);

  it("파일 업로드 후 미리 보기와 개행 렌더링을 갱신해야 한다", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await page.goto(baseUrl);
      const multilineDescription = ["첫 줄", "둘째 줄"].join("\n");

      await page.setInputFiles("#sourceFile", {
        name: "inline.yaml",
        mimeType: "application/yaml",
        buffer: Buffer.from(buildInlineOpenApi(multilineDescription, "/uploaded")),
      });

      await expectPreviewPath(page, "/uploaded");
      const overviewDescriptionStyle = await page.evaluate(() => {
        const preview = document.getElementById("preview");
        const cell = preview?.querySelector(".preview-table tbody tr:nth-child(4) td");
        if (!(cell instanceof HTMLElement)) return null;
        return {
          text: cell.textContent,
          whiteSpace: getComputedStyle(cell).whiteSpace,
        };
      });

      expect(overviewDescriptionStyle?.text).toBe(multilineDescription);
      expect(overviewDescriptionStyle?.whiteSpace).toContain("pre");
    } finally {
      await context.close();
    }
  }, 60_000);

  it("요청과 응답의 속성, 설명, 예시는 HTML과 XLSX에서 같은 텍스트로 표시한다", async () => {
    const page = await browser.newPage({ acceptDownloads: true });
    try {
      await page.goto(baseUrl);
      for (const text of ["<em>값</em>", "'&amp;\"", "첫 줄\n둘째 줄", "\n첫 줄"]) {
        const content = {
          "application/json": {
            schema: {
              type: "object",
              properties: { [text]: { type: "string", description: text } },
              required: [text],
            },
            examples: { test: { summary: text, value: text } },
          },
        };
        const post = {
          requestBody: { content },
          responses: { 200: { description: text, content } },
        };
        await page.fill(
          "#sourceText",
          JSON.stringify({
            openapi: "3.0.0",
            info: { title: "test", version: "1" },
            paths: { "/post": { post } },
          })
        );
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.click("#convertBtn"),
        ]);
        const preview = page.locator(".endpoint-block");
        expect(await preview.locator("em").count()).toBe(0);
        expect(await preview.locator(".sample-code").allTextContents()).toEqual([text, text]);
        const titles = [`요청 예시: ${text}`, `응답 200 예시: ${text}`];
        expect(await preview.locator(".sample-title").allTextContents()).toEqual(titles);
        const fields = await preview
          .locator("tr:has(td.center)")
          .evaluateAll((rows) =>
            rows.map((row) => Array.from(row.children, (cell) => cell.textContent))
          );
        expect(fields).toEqual(Array(2).fill([text, "string", "", "O", text]));
        const book = await new ExcelJS.Workbook().xlsx.readFile(await download.path());
        const sheet = book.getWorksheet("기타 API");
        const values: string[][] = [];
        const samples: string[] = [];
        sheet?.eachRow((row) => {
          if (row.getCell(5).text === "O")
            values.push([2, 3, 4, 5, 6].map((i) => row.getCell(i).text));
          if (titles.includes(row.getCell(2).text))
            samples.push(row.getCell(2).text, sheet.getCell(row.number + 1, 2).text);
        });
        expect(values).toEqual(fields);
        expect(samples).toEqual([titles[0], text, titles[1], text]);
      }
    } finally {
      await page.close();
    }
  }, 60_000);

  const cases = [
    { ref: "./operation.json", tags: [] },
    { ref: "../operation.json", tags: ["users"] },
    { ref: "./nested/operation.json", tags: ["users", "admin", "products"] },
    {
      ref: "./collision.json",
      tags: ["a:b", "a/b", "MyAPI"],
      names: ["a b API", "a b API (2)", "MyAPI"],
    },
  ];
  for (const { ref, tags, names: expectedNames } of cases) {
    const tagNames = expectedNames ?? (tags.length ? tags : ["기타"]).map((tag) => `${tag} API`);
    it(`${ref}: URL 편집 후 다운로드 직전 미리 보기와 XLSX에 참조·태그·인증을 반영해야 한다`, async () => {
      const page = await browser.newPage({ acceptDownloads: true });
      try {
        const root = `${baseUrl}/spec/v1/main.json`;
        let loads = 0;
        await page.route(root, (route) => {
          loads++;
          return route.fulfill({ body: buildInlineOpenApi("원본", "/original") });
        });
        await page.goto(`${baseUrl}/?url=${encodeURIComponent(root)}`);
        await expectPreviewPath(page, "/original");

        // 다운로드 이벤트가 전달될 때는 이미 렌더링이 끝날 수 있어 링크 클릭 시점에 기록한다.
        await page.evaluate(() => {
          const click = HTMLAnchorElement.prototype.click;
          HTMLAnchorElement.prototype.click = function () {
            const preview = document.querySelector("#preview:not([hidden])");
            document.body.dataset.tabs = JSON.stringify(
              Array.from(
                preview?.querySelectorAll(".preview-tab-btn") ?? [],
                (tab) => tab.textContent
              )
            );
            click.call(this);
          };
        });

        const summary = `참조 ${ref}`;
        const operation = { get: { tags, summary, responses: { 200: { description: "성공" } } } };
        const target = new URL(ref, root).href;
        await page.route(target, (route) => route.fulfill({ json: operation }));
        for (const auth of [false, true]) {
          const path = `/edited-${auth}`;
          const content = JSON.stringify({
            openapi: "3.0.0",
            info: { title: "Edited", version: "1" },
            components: {
              securitySchemes: auth ? { token: { type: "http", scheme: "bearer" } } : {},
            },
            paths: { [path]: { $ref: ref } },
          });
          await page.fill("#sourceText", content);
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            page.click("#convertBtn"),
          ]);
          const names = ["개요", ...(auth ? ["인증"] : []), "API 항목", ...tagNames];
          expect(await page.locator("body").getAttribute("data-tabs")).toBe(JSON.stringify(names));
          expect(await page.locator(".endpoint-path").allTextContents()).toEqual(
            tagNames.map(() => path)
          );
          expect(await page.textContent("#preview")).toContain(summary);
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.readFile(await download.path());
          expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(names);
          expect(workbook.getWorksheet("API 항목")?.getCell("C3").value).toBe(path);
          expect(workbook.getWorksheet("API 항목")?.getCell("D3").value).toBe(summary);
          expect(loads).toBe(1);
        }
        // 정상 본문이라도 HTTP 오류면 이전 미리 보기를 지운다.
        await page.route(target, (route) => route.fulfill({ status: 404, json: operation }));
        await page.click("#convertBtn");
        await page.locator("#status.error").waitFor();
        expect(await page.isHidden("#preview")).toBe(true);
        expect(await page.textContent("#preview")).toBe("");
      } finally {
        await page.close();
      }
    }, 60_000);
  }
});

function buildInlineOpenApi(description: string, path: string): string {
  return JSON.stringify({
    openapi: "3.0.0",
    info: {
      title: "Inline API",
      version: "1.0.0",
      description,
    },
    paths: {
      [path]: {
        get: {
          summary: "상태 조회",
          responses: {
            "200": {
              description: "성공",
            },
          },
        },
      },
    },
  });
}

function buildTaggedOpenApi(tagCount: number): string {
  const paths: Record<string, unknown> = {};
  const tags = Array.from({ length: tagCount }, (_, index) => {
    const tagNumber = index + 1;
    const name = `tag-${tagNumber}`;
    paths[`/${name}`] = {
      get: {
        tags: [name],
        summary: `${name} 조회`,
        responses: {
          "200": {
            description: "성공",
          },
        },
      },
    };
    return { name, description: `매우 긴 ${name} 미리보기` };
  });

  return JSON.stringify({
    openapi: "3.0.0",
    info: {
      title: "Many Tagged API",
      version: "1.0.0",
    },
    tags,
    paths,
  });
}

function buildInlineOpenApiWithServers(descriptions: string[], path: string): string {
  return JSON.stringify({
    openapi: "3.0.0",
    info: {
      title: "Inline Server API",
      version: "1.0.0",
    },
    servers: [
      { url: "https://dev.example.com", description: "개발" },
      { url: "https://prod.example.com", description: "운영" },
      ...descriptions.map((description, i) => ({
        url: `https://extra${i}.example.com`,
        description,
      })),
    ],
    paths: {
      [path]: {
        get: {
          summary: "상태 조회",
          responses: {
            "200": {
              description: "성공",
            },
          },
        },
      },
    },
  });
}

async function expectPreviewPath(page: import("playwright").Page, path: string): Promise<void> {
  await page.waitForFunction(
    (expectedPath) => document.getElementById("preview")?.textContent?.includes(expectedPath),
    path,
    { timeout: 30_000 }
  );
}

async function verifyXlsx(
  filePath: string,
  fixture: Extract<Fixture, { shouldError: false }>
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  // 필수 시트 존재 확인
  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  expect(sheetNames).toContain("개요");
  if (fixture.expectedAuthSheet) {
    expect(sheetNames).toContain("인증");
  } else {
    expect(sheetNames).not.toContain("인증");
  }
  expect(sheetNames).toContain("API 항목");

  // 개요 시트: API 제목 확인 (B2="속성"/C2="값" 헤더, B3="제목"/C3=title 데이터)
  const overviewSheet = workbook.getWorksheet("개요");
  expect(overviewSheet).toBeDefined();
  if (overviewSheet) {
    expect(overviewSheet.getCell("C3").value).toBe(fixture.expectedTitle);
  }

  verifyApiSheet(workbook, fixture);
}

function verifyApiSheet(
  workbook: ExcelJS.Workbook,
  fixture: Extract<Fixture, { shouldError: false }>
): void {
  const apiSheet = workbook.getWorksheet("API 항목");
  expect(apiSheet).toBeDefined();
  if (!apiSheet) return;

  // 헤더는 row 2, 데이터는 row 3부터
  let dataRowCount = 0;
  apiSheet.eachRow((_row, rowNumber) => {
    if (rowNumber >= 3 && apiSheet.getCell(`B${rowNumber}`).value !== null) {
      dataRowCount++;
    }
  });
  expect(dataRowCount).toBe(fixture.expectedEndpoints);

  // 첫 번째 엔드포인트 실제 값 확인
  if (fixture.expectedFirstEndpoint !== null) {
    expect(apiSheet.getCell("B3").value).toBe(fixture.expectedFirstEndpoint.method);
    expect(apiSheet.getCell("C3").value).toBe(fixture.expectedFirstEndpoint.path);
  }
}

async function verifyPreview(
  page: import("playwright").Page,
  fixture: Extract<Fixture, { shouldError: false }>
): Promise<void> {
  // 미리 보기 컨테이너가 표시되어야 한다
  const isPreviewVisible = await page.evaluate(() => {
    const el = document.getElementById("preview");
    return el !== null && !el.hidden;
  });
  expect(isPreviewVisible).toBe(true);

  const tabLabels = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".preview-tab-btn")).map(
      (tab) => tab.textContent?.trim() ?? ""
    )
  );
  expect(tabLabels).toContain("개요");
  expect(tabLabels).toContain("API 항목");
  if (fixture.expectedAuthSheet) {
    expect(tabLabels).toContain("인증");
  } else {
    expect(tabLabels).not.toContain("인증");
  }

  // "API 항목" 탭 클릭 후 엔드포인트 행 수 검증
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".preview-tab-btn"));
    const apiTab = tabs.find((t) => t.textContent?.trim() === "API 항목");
    apiTab?.click();
  });

  if (fixture.expectedEndpoints === 0) {
    const emptyText = await page.evaluate(() => {
      const panels = Array.from(document.querySelectorAll(".preview-panel"));
      const activePanel = panels.find((p) => p.classList.contains("active"));
      return activePanel?.textContent ?? "";
    });
    expect(emptyText).toContain("정의된 API 항목이 없습니다");
  } else {
    const rowCount = await page.evaluate(() => {
      const panels = Array.from(document.querySelectorAll(".preview-panel"));
      const activePanel = panels.find((p) => p.classList.contains("active"));
      return activePanel?.querySelectorAll("tbody tr").length ?? 0;
    });
    expect(rowCount).toBe(fixture.expectedEndpoints);
  }
}
