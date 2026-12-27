export interface AutoHealConfig {
  llm: LLMConfig;
  playwright: PlaywrightConfig;
  heal: HealConfig;
  dom: DOMConfig;
  reporters: ReporterType[];
  outputDir: string;
}

export interface LLMConfig {
  provider: LLMProvider;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  maxTokens: number;
  temperature?: number;
}

export interface PlaywrightConfig {
  configPath: string;
  timeout: number;
  retries: number;
}

export interface HealConfig {
  maxRetries: number;
  commitOnSuccess: boolean;
  backupOriginal: boolean;
  dryRun: boolean;
}

export interface DOMConfig {
  maxDepth: number;
  maxNodes: number;
  includeStyles: boolean;
  includeHidden: boolean;
}

export type LLMProvider = "openai" | "anthropic" | "ollama";
export type ReporterType = "terminal" | "json";

export interface TestRunResult {
  passed: boolean;
  filePath: string;
  errors: TestError[];
  stdout: string;
  stderr: string;
  /** Playwright's own page snapshot, taken when the test failed. */
  failureSnapshot?: string;
  duration: number;
}

export interface TestError {
  message: string;
  stack: string;
  location: ErrorLocation;
  type: ErrorType;
  selector?: string;
  expectedValue?: string;
  actualValue?: string;
}

export interface ErrorLocation {
  file: string;
  line: number;
  column: number;
}

export type ErrorType =
  | "selector_not_found"
  | "timeout"
  | "assertion_failed"
  | "navigation_error"
  | "network_error"
  | "unknown";

export interface DOMSnapshot {
  url: string;
  title: string;
  html: string;
  simplified: string;
  interactiveElements: InteractiveElement[];
  timestamp: number;
}

export interface InteractiveElement {
  tag: string;
  type?: string;
  id?: string;
  classes: string[];
  text?: string;
  placeholder?: string;
  name?: string;
  href?: string;
  ariaLabel?: string;
  testId?: string;
  xpath: string;
  cssPath: string;
}

export interface HealContext {
  testFilePath: string;
  testCode: string;
  error: TestError;
  failureSnapshot?: string;
  /** The page as it looks on first load. */
  domSnapshot?: DOMSnapshot;
  previousFixes: PreviousFix[];
}

export interface PreviousFix {
  attempt: number;
  suggestion: FixSuggestion;
  /** Why this attempt did not work, in words the model can use. */
  result: string;
}

export interface FixSuggestion {
  explanation: string;
  changes: FileChange[];
  confidence: number;
}

export interface FileChange {
  filePath: string;
  oldCode: string;
  newCode: string;
  lineStart: number;
  lineEnd: number;
}

export interface HealResult {
  success: boolean;
  filePath: string;
  attempts: number;
  finalFix?: FixSuggestion;
  appliedDiff?: string;
  committed?: boolean;
  commitHash?: string;
  totalDuration: number;
}

export interface AnalysisResult {
  filePath: string;
  errors: TestError[];
  errorPatterns: ErrorPattern[];
  suggestedFixes: FixSuggestion[];
  domSnapshot?: DOMSnapshot;
}

export interface ErrorPattern {
  type: ErrorType;
  frequency: number;
  selector?: string;
  description: string;
}
