#!/usr/bin/env bun
import { parseCliArgs, showHelp, showProgress, showVersion } from "./cli/commands";
import { parseOpenApi } from "./parser/openapi-parser";
import { handleError } from "./utils/error-handler";

async function main(): Promise<void> {
  const options = parseCliArgs(Bun.argv.slice(2));
  if (options.help) return showHelp();
  if (options.version) return showVersion();

  // 도움말이나 입력 오류에는 변환 모듈을 로드하지 않는다.
  showProgress(`📄 OpenAPI 문서 읽는 중: ${options.inputPath}`);
  const document = await parseOpenApi(options.inputPath);
  showProgress("🔄 API 엔드포인트 추출 중...");
  const { extractEndpoints } = await import("./transformer/endpoint-extractor");
  const data = extractEndpoints(document);
  showProgress(`✅ ${data.endpoints.length}개의 API 항목을 발견했습니다.`);
  showProgress("📊 XLSX 파일 생성 중...");
  const { writeXlsx } = await import("./writer/xlsx-writer");
  const outputPath = await writeXlsx(data, options);
  console.log(`변환 완료: ${outputPath}`);
}

main().catch(handleError);
