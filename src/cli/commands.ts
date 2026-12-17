/**
 * CLI 명령어 및 옵션 처리
 * @module cli/commands
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AppError, type CliOptions } from "../models/types";
import { ErrorMessages } from "../utils/error-handler";

/** 버전 정보 */
declare const OTD_VERSION: string | undefined;
declare const OTD_BUILD_DATE: string | undefined;

const DEFAULT_VERSION = "1.0.0";
const DEFAULT_BUILD_DATE = "development";
const VERSION = resolveVersion({
  definedVersion: typeof OTD_VERSION !== "undefined" ? OTD_VERSION : undefined,
  envVersion: process.env.OTD_VERSION,
  npmPackageVersion: process.env.npm_package_version,
  get packageVersion() {
    return resolvePackageVersionFrom(dirname(fileURLToPath(import.meta.url)));
  },
});
const BUILD_DATE = resolveBuildDate({
  definedBuildDate: typeof OTD_BUILD_DATE !== "undefined" ? OTD_BUILD_DATE : undefined,
  envBuildDate: process.env.OTD_BUILD_DATE,
});

export function resolveVersion(params?: {
  definedVersion?: string;
  envVersion?: string;
  npmPackageVersion?: string;
  packageVersion?: string;
}): string {
  return (
    params?.definedVersion ??
    params?.envVersion ??
    params?.npmPackageVersion ??
    params?.packageVersion ??
    DEFAULT_VERSION
  );
}

export function resolveBuildDate(params?: {
  definedBuildDate?: string;
  envBuildDate?: string;
  fallbackBuildDate?: string;
}): string {
  return (
    params?.definedBuildDate ??
    params?.envBuildDate ??
    params?.fallbackBuildDate ??
    DEFAULT_BUILD_DATE
  );
}

/**
 * CLI 인자를 파싱합니다.
 *
 * @param args - 명령줄 인자 배열 (Bun.argv.slice(2))
 * @returns 파싱된 옵션
 * @throws {AppError} 알 수 없는 옵션이나 필수 인자 누락 시
 */
export function parseCliArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    inputPath: "",
    outputPath: undefined,
    force: false,
    help: false,
    version: false,
  };

  let input = "";
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg) continue;
    switch (arg) {
      case "--help":
      case "-h":
        return { ...options, help: true };
      case "--version":
      case "-v":
        return { ...options, version: true };
      case "--force":
      case "-f":
        options.force = true;
        break;
      case "--output":
      case "-o": {
        const output = args[++i];
        if (!output || output.startsWith("-")) {
          throw new AppError(
            "MISSING_ARGUMENT",
            "--output 옵션에 경로가 필요합니다.",
            "사용법: otd -o <경로> <입력파일>"
          );
        }
        options.outputPath = output;
        break;
      }
      default:
        if (arg.startsWith("-")) throw ErrorMessages.unknownOption(arg);
        input ||= arg;
    }
  }
  return { ...options, inputPath: input, help: !input };
}

export function resolvePackageVersionFrom(dir: string): string {
  for (;;) {
    try {
      const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      if (version) return version;
    } catch {
      // 파일이 없거나 읽을 수 없으면 상위 디렉토리에서 계속 찾는다.
    }
    const parent = dirname(dir);
    if (parent === dir) return DEFAULT_VERSION;
    dir = parent;
  }
}

/**
 * 도움말을 stdout에 출력합니다.
 */
export function showHelp(): void {
  const helpText = `otd - OpenAPI To Document 변환 도구

사용법:
  otd [옵션] <입력파일>

인자:
  입력파일    OpenAPI v3 문서 파일 (YAML 또는 JSON)

옵션:
  -o, --output <경로>  출력 파일 경로 (기본값: 입력파일명.xlsx)
  -f, --force          기존 파일 덮어쓰기
  -h, --help           도움말 표시
  -v, --version        버전 정보 표시

예시:
  otd openapi.yaml
  otd openapi.json -o api-spec.xlsx
  otd spec.yaml -o ./docs/ --force
`;

  console.log(helpText);
}

/**
 * 버전 정보를 stdout에 출력합니다.
 */
export function showVersion(): void {
  console.log(`otd v${VERSION} (${BUILD_DATE})`);
}

/**
 * 진행 상황을 stderr에 출력합니다.
 *
 * @param message - 진행 상황 메시지
 */
export function showProgress(message: string): void {
  console.error(message);
}
