import type { OpenAPI, OpenAPIV3 } from "openapi-types";
import { AppError } from "../models/types";
import { ErrorMessages } from "../utils/error-handler";

export function validateOpenApiDocument(api: OpenAPI.Document): OpenAPIV3.Document {
  if (!("openapi" in api) || typeof api.openapi !== "string")
    throw ErrorMessages.unsupportedVersion();
  if (!api.openapi.startsWith("3.")) {
    throw new AppError(
      "UNSUPPORTED_VERSION",
      `지원하지 않는 OpenAPI 버전입니다: ${api.openapi}`,
      "OpenAPI 3.0.x 또는 3.1.x 버전을 사용하세요."
    );
  }
  return api as OpenAPIV3.Document;
}
