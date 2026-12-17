/**
 * Error Handler 단위 테스트
 * @module tests/error-handler.test
 */

import { describe, expect, it } from "bun:test";
import { AppError, EXIT_CODES } from "../src/models/types";
import { ErrorMessages } from "../src/utils/error-handler";

describe("Error Handler", () => {
  describe("AppError", () => {
    it("올바른 속성을 가져야 한다", () => {
      const error = new AppError("FILE_NOT_FOUND", "파일을 찾을 수 없습니다", "경로를 확인하세요.");

      expect(error.code).toBe("FILE_NOT_FOUND");
      expect(error.message).toBe("파일을 찾을 수 없습니다");
      expect(error.hint).toBe("경로를 확인하세요.");
      expect(error.name).toBe("AppError");
    });

    it("올바른 종료 코드를 반환해야 한다", () => {
      const error = new AppError("FILE_NOT_FOUND", "테스트", "힌트");

      expect(error.exitCode).toBe(1);
    });

    it("원인 오류를 포함할 수 있어야 한다", () => {
      const cause = new Error("원인 오류");
      const error = new AppError("INVALID_OPENAPI", "테스트", "힌트", cause);

      expect(error.cause).toBe(cause);
    });
  });

  describe("EXIT_CODES", () => {
    const groups = [
      ["FILE_NOT_FOUND", "FILE_EXISTS", "FILE_READ_ERROR", "UNKNOWN_OPTION", "MISSING_ARGUMENT"],
      ["INVALID_OPENAPI", "UNSUPPORTED_VERSION"],
      ["WRITE_ERROR"],
    ] as const;
    it("모든 오류 코드의 종료 값은 메시지 및 원인과 독립적이다", () => {
      expect(Object.keys(EXIT_CODES).sort()).toEqual(groups.flat().sort());
      for (const [index, codes] of groups.entries()) {
        for (const code of codes) {
          for (const cause of [undefined, new Error("inner")]) {
            const error = new AppError(code, cause?.message ?? "", "help", cause);
            expect(error.exitCode).toBe(index + 1);
            expect(error.cause).toBe(cause);
          }
        }
      }
    });
  });

  describe("ErrorMessages", () => {
    it("fileNotFound가 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.fileNotFound("/path/to/file.yaml");

      expect(error.code).toBe("FILE_NOT_FOUND");
      expect(error.message).toContain("/path/to/file.yaml");
    });

    it("fileExists가 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.fileExists("/path/to/output.xlsx");

      expect(error.code).toBe("FILE_EXISTS");
      expect(error.hint).toContain("--force");
    });

    it("invalidOpenApi가 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.invalidOpenApi();

      expect(error.code).toBe("INVALID_OPENAPI");
    });

    it("unsupportedVersion이 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.unsupportedVersion();

      expect(error.code).toBe("UNSUPPORTED_VERSION");
      expect(error.hint).toContain("v3");
    });

    it("unknownOption이 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.unknownOption("--bad-option");

      expect(error.code).toBe("UNKNOWN_OPTION");
      expect(error.message).toContain("--bad-option");
    });

    it("missingArgument가 올바른 AppError를 반환해야 한다", () => {
      const error = ErrorMessages.missingArgument();

      expect(error.code).toBe("MISSING_ARGUMENT");
    });
  });
});
