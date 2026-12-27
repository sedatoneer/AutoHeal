import type { TestError, ErrorType, ErrorPattern, AnalysisResult } from "../types";

const ERROR_PATTERNS: Array<{
  pattern: RegExp;
  type: ErrorType;
  extractSelector?: (match: RegExpMatchArray) => string;
}> = [
  {
    pattern: /locator\(['"`](.+?)['"`]\).*not visible|not found|waiting for/i,
    type: "selector_not_found",
    extractSelector: (m) => m[1],
  },
  {
    pattern: /Locator\.click:.*Timeout (\d+)ms exceeded/i,
    type: "timeout",
  },
  {
    pattern: /page\.goto.*net::ERR|navigation.*failed/i,
    type: "navigation_error",
  },
  {
    pattern: /expect\(.*\)\.(toBe|toEqual|toContain|toHaveText|toBeVisible)/i,
    type: "assertion_failed",
  },
  {
    pattern: /page\.fill.*Timeout|page\.click.*Timeout|waitFor.*Timeout/i,
    type: "timeout",
  },
  {
    pattern: /strict mode violation.*resolved to (\d+) elements/i,
    type: "selector_not_found",
  },
  {
    pattern: /waiting for selector ['"`](.+?)['"`]/i,
    type: "selector_not_found",
    extractSelector: (m) => m[1],
  },
  {
    pattern: /ERR_CONNECTION_REFUSED|ECONNREFUSED|ECONNRESET/i,
    type: "network_error",
  },
];

const LOCATION_PATTERN = /at .+? \((.+?):(\d+):(\d+)\)/;
const SELECTOR_INLINE_PATTERN =
  /getByRole\(['"`](.+?)['"`]\)|getByText\(['"`](.+?)['"`]\)|getByLabel\(['"`](.+?)['"`]\)|getByTestId\(['"`](.+?)['"`]\)|locator\(['"`](.+?)['"`]\)/;

export function parseTestErrors(output: string, filePath: string): TestError[] {
  const errors: TestError[] = [];
  const blocks = output.split(/\n(?=\s*\d+\)|\s*Error:|TimeoutError:|expect\()/);

  for (const block of blocks) {
    if (!block.trim()) continue;

    const type = detectErrorType(block);
    if (type === null) continue;

    const location = extractLocation(block, filePath);
    const selector = extractSelector(block);

    const firstLine = block.split("\n").find((l) => l.trim().length > 0) ?? block;
    const message = firstLine.trim().replace(/^\d+\)\s*/, "");

    if (!message) continue;

    errors.push({
      message,
      stack: block.trim(),
      location,
      type,
      selector: selector ?? undefined,
    });
  }

  // Playwright's test header also matches; drop it when a real error was found.
  const classified = errors.filter((error) => error.type !== "unknown");
  if (classified.length > 0) return classified;

  if (errors.length === 0 && output.includes("Error")) {
    const lines = output.split("\n");
    const errorLine = lines.find(
      (l) => l.includes("Error:") || l.includes("error:")
    );

    if (errorLine) {
      errors.push({
        message: errorLine.trim(),
        stack: output.trim(),
        location: { file: filePath, line: 0, column: 0 },
        type: detectErrorType(output) ?? "unknown",
      });
    }
  }

  return errors;
}

function detectErrorType(text: string): ErrorType | null {
  for (const { pattern, type } of ERROR_PATTERNS) {
    if (pattern.test(text)) return type;
  }

  if (
    text.toLowerCase().includes("error") ||
    text.toLowerCase().includes("failed") ||
    text.toLowerCase().includes("timeout")
  ) {
    return "unknown";
  }

  return null;
}

function extractLocation(
  block: string,
  defaultFile: string
): TestError["location"] {
  const match = block.match(LOCATION_PATTERN);

  if (match) {
    return {
      file: match[1],
      line: parseInt(match[2], 10),
      column: parseInt(match[3], 10),
    };
  }

  return { file: defaultFile, line: 0, column: 0 };
}

function extractSelector(block: string): string | null {
  const errorLineMatch = block.match(
    /locator\(['"`](.+?)['"`]\)|waiting for selector ['"`](.+?)['"`]/i
  );
  if (errorLineMatch) {
    return errorLineMatch[1] ?? errorLineMatch[2] ?? null;
  }

  const inlineMatch = block.match(SELECTOR_INLINE_PATTERN);
  if (inlineMatch) {
    return (
      inlineMatch[1] ??
      inlineMatch[2] ??
      inlineMatch[3] ??
      inlineMatch[4] ??
      inlineMatch[5] ??
      null
    );
  }

  return null;
}

export function groupErrorPatterns(errors: TestError[]): ErrorPattern[] {
  const groups = new Map<string, ErrorPattern>();

  for (const error of errors) {
    const key = `${error.type}:${error.selector ?? "no-selector"}`;

    if (groups.has(key)) {
      const existing = groups.get(key)!;
      existing.frequency++;
    } else {
      groups.set(key, {
        type: error.type,
        frequency: 1,
        selector: error.selector,
        description: describeError(error),
      });
    }
  }

  return Array.from(groups.values()).sort((a, b) => b.frequency - a.frequency);
}

function describeError(error: TestError): string {
  switch (error.type) {
    case "selector_not_found":
      return error.selector
        ? `Selector "${error.selector}" not found in the DOM`
        : "Element not found in the DOM";
    case "timeout":
      return "Operation timed out waiting for an element or condition";
    case "assertion_failed":
      return "Test assertion did not match the expected value";
    case "navigation_error":
      return "Page navigation or network request failed";
    case "network_error":
      return "Network connection error — server may not be running";
    default:
      return error.message.slice(0, 100);
  }
}

export function buildAnalysisResult(
  filePath: string,
  output: string
): AnalysisResult {
  const errors = parseTestErrors(output, filePath);
  const errorPatterns = groupErrorPatterns(errors);

  return {
    filePath,
    errors,
    errorPatterns,
    suggestedFixes: [],
  };
}
