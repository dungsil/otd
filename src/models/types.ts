/**
 * 공유 타입 정의
 * @module models/types
 */

/** 지원하는 HTTP 메서드 */
export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE" | "HEAD" | "OPTIONS";

/**
 * 개별 API 엔드포인트 정보
 * OpenAPI paths에서 추출된 정보를 정규화한 구조
 */
export interface EndpointInfo {
  /** HTTP 메서드 */
  method: HttpMethod;
  /** API 경로 (예: '/users/{id}') */
  path: string;
  /** 요약 설명 */
  summary: string;
  /** 상세 설명 */
  description: string;
  /** 요청 매개변수 목록 */
  parameters: ParameterInfo[];
  /** 요청 본문 정보 (여러 Content-Type 지원) */
  requestBodies: RequestBodyInfo[];
  /** 응답 정보 목록 */
  responses: ResponseInfo[];
  /** 태그 목록 */
  tags: string[];
  /** Operation ID (선택) */
  operationId?: string;
}

/** 매개변수와 스키마 속성에 공통으로 표시하는 열 */
interface FieldInfo {
  name: string;
  required: boolean;
  type: string;
  format?: string;
  description?: string;
}

export interface ParameterInfo extends FieldInfo {
  in: "query" | "path" | "header" | "cookie";
  example?: string;
}

interface BodyInfo {
  properties: SchemaPropertyInfo[];
  samples: SampleInfo[];
}

export interface RequestBodyInfo extends BodyInfo {
  required: boolean;
  contentType: string;
  /** 스키마 문자열 표현 */
  schema: string;
}

/**
 * 샘플 데이터 정보
 */
export interface SampleInfo {
  /** 샘플 이름 (선택, named example의 경우) */
  name?: string;
  /** 샘플 요약 (선택) */
  summary?: string;
  /** 샘플 JSON 문자열 */
  value: string;
}

export interface SchemaPropertyInfo extends FieldInfo {
  /** 중첩 속성 목록 (object 또는 array<object>인 경우) */
  children?: SchemaPropertyInfo[];
}

export interface ResponseInfo extends BodyInfo {
  statusCode: string;
  description: string;
  contentType?: string;
  schema?: string;
}

/**
 * API 문서 메타 정보
 */
export interface ApiMetaInfo {
  /** API 제목 */
  title: string;
  /** API 버전 */
  version: string;
  /** API 설명 */
  description: string;
  /** 서버 목록 */
  servers: ServerInfo[];
}

/**
 * 서버 정보
 */
export interface ServerInfo {
  /** 서버 URL */
  url: string;
  /** 서버 설명 (선택) */
  description?: string;
}

/**
 * 보안 스키마 정보
 */
export interface SecuritySchemeInfo {
  /** 스키마 이름 */
  name: string;
  /** 스키마 유형 */
  type: "apiKey" | "http" | "oauth2" | "openIdConnect";
  /** 위치 (apiKey 전용) */
  in?: "query" | "header" | "cookie";
  /** 파라미터명 (apiKey 전용) */
  parameterName?: string;
  /** 스키마 (http 전용) */
  scheme?: string;
  /** Bearer 형식 (http 전용) */
  bearerFormat?: string;
  /** 설명 (선택) */
  description?: string;
}

/** CLI 옵션 파싱 결과 */
export interface CliOptions {
  /** 입력 파일 경로 */
  inputPath: string;
  /** 출력 파일 경로 (선택) */
  outputPath?: string;
  /** 기존 파일 덮어쓰기 여부 */
  force: boolean;
  /** 도움말 표시 요청 */
  help: boolean;
  /** 버전 표시 요청 */
  version: boolean;
}

/** 오류 코드별 종료 코드 매핑 */
export const EXIT_CODES = {
  FILE_NOT_FOUND: 1,
  FILE_EXISTS: 1,
  FILE_READ_ERROR: 1,
  INVALID_OPENAPI: 2,
  UNSUPPORTED_VERSION: 2,
  WRITE_ERROR: 3,
  UNKNOWN_OPTION: 1,
  MISSING_ARGUMENT: 1,
};
export type ErrorCode = keyof typeof EXIT_CODES;

/** 구조화된 애플리케이션 오류 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly hint: string,
    readonly cause?: Error
  ) {
    super(message);
    this.name = "AppError";
  }

  /**
   * 종료 코드 반환
   */
  get exitCode(): number {
    return EXIT_CODES[this.code];
  }
}

/**
 * XLSX 생성에 필요한 전체 데이터
 */
export interface XlsxData {
  /** API 메타 정보 */
  meta: ApiMetaInfo;
  /** 보안 스키마 목록 */
  securitySchemes: SecuritySchemeInfo[];
  /** 엔드포인트 목록 */
  endpoints: EndpointInfo[];
  /** 태그 목록 (시트명에 사용) */
  tags: TagInfo[];
}

/**
 * 태그 정보
 */
export interface TagInfo {
  /** 태그 이름 */
  name: string;
  /** 태그 설명 (선택) */
  description?: string;
}
