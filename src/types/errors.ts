export class AutoHealError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AutoHealError";
  }
}

export class ConfigError extends AutoHealError {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export class RunnerError extends AutoHealError {
  constructor(
    message: string,
    public readonly exitCode: number,
    public readonly stderr: string
  ) {
    super(message);
    this.name = "RunnerError";
  }
}

export class LLMError extends AutoHealError {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "LLMError";
  }
}

export class PatchError extends AutoHealError {
  constructor(
    message: string,
    public readonly filePath: string
  ) {
    super(message);
    this.name = "PatchError";
  }
}

export class DOMCaptureError extends AutoHealError {
  constructor(message: string) {
    super(message);
    this.name = "DOMCaptureError";
  }
}

export class ParseError extends AutoHealError {
  constructor(
    message: string,
    public readonly raw: string
  ) {
    super(message);
    this.name = "ParseError";
  }
}
