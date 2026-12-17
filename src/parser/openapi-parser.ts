import { existsSync } from "node:fs";
import type { OpenAPIV3 } from "openapi-types";
import { AppError } from "../models/types";
import { ErrorMessages } from "../utils/error-handler";
import { validateOpenApiDocument } from "./validate";

/** 파일 기반 문서를 읽고 상대 참조를 해소한다. */
export async function parseOpenApi(filePath: string): Promise<OpenAPIV3.Document> {
  if (!existsSync(filePath)) throw ErrorMessages.fileNotFound(filePath);
  const { default: SwaggerParser } = await import("@apidevtools/swagger-parser");
  try {
    return validateOpenApiDocument(await SwaggerParser.dereference(filePath));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw ErrorMessages.invalidOpenApi(error instanceof Error ? error : undefined);
  }
}
