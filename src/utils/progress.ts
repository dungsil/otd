const steps = {
  parse: "OpenAPI 문서 파싱",
  extract: "엔드포인트 추출",
  write: "XLSX 파일 생성",
};
export type ProgressStep = keyof typeof steps;

export class Progress {
  constructor(private enabled = true) {}

  start(step: ProgressStep): void {
    if (this.enabled) console.error(`[진행] ${steps[step]} 중...`);
  }

  done(step: ProgressStep, detail?: string): void {
    if (this.enabled) console.error(`[완료] ${steps[step]} 완료${detail ? ` (${detail})` : ""}`);
  }

  info(message: string): void {
    if (this.enabled) console.error(`[정보] ${message}`);
  }
}

export function createProgress(enabled = true): Progress {
  return new Progress(enabled);
}
