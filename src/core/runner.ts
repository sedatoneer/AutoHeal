import { spawn } from "child_process";
import path from "path";
import type { TestRunResult, TestError } from "../types";
import { parseTestErrors } from "./analyzer";
import { logger } from "../utils/logger";

interface RunOptions {
  configPath?: string;
  timeout?: number;
  reporter?: string;
  headed?: boolean;
  project?: string;
}

export async function runTestFile(
  filePath: string,
  options: RunOptions = {}
): Promise<TestRunResult> {
  const start = Date.now();

  const args = buildPlaywrightArgs(filePath, options);
  logger.debug(`Running: npx playwright test ${args.join(" ")}`);

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";

    const proc = spawn("npx", ["playwright", "test", ...args], {
      cwd: path.dirname(filePath),
      env: {
        ...process.env,
        PLAYWRIGHT_FORCE_TTY: "0",
        CI: "true",
      },
      shell: process.platform === "win32",
    });

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on("close", (code) => {
      const duration = Date.now() - start;
      const passed = code === 0;
      const combined = stdout + "\n" + stderr;
      const errors = passed ? [] : parseTestErrors(combined, filePath);

      resolve({
        passed,
        filePath,
        errors,
        stdout,
        stderr,
        duration,
      });
    });

    proc.on("error", (err) => {
      const duration = Date.now() - start;
      resolve({
        passed: false,
        filePath,
        errors: [
          {
            message: err.message,
            stack: err.stack ?? "",
            location: { file: filePath, line: 0, column: 0 },
            type: "unknown",
          },
        ],
        stdout,
        stderr: err.message,
        duration,
      });
    });
  });
}

export async function runAllFailingTests(
  testDir: string,
  options: RunOptions = {}
): Promise<TestRunResult[]> {
  return new Promise((resolve) => {
    const args = ["--reporter=json"];

    if (options.configPath) {
      args.push(`--config=${options.configPath}`);
    }

    let stdout = "";
    let stderr = "";

    const proc = spawn("npx", ["playwright", "test", ...args], {
      cwd: testDir,
      env: { ...process.env, CI: "true" },
      shell: process.platform === "win32",
    });

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on("close", () => {
      const results = parseJSONReport(stdout, stderr);
      resolve(results);
    });

    proc.on("error", () => {
      resolve([]);
    });
  });
}

function buildPlaywrightArgs(filePath: string, options: RunOptions): string[] {
  const args = [filePath, "--reporter=list"];

  if (options.configPath) {
    args.push(`--config=${options.configPath}`);
  }

  if (options.timeout) {
    args.push(`--timeout=${options.timeout}`);
  }

  if (options.headed) {
    args.push("--headed");
  }

  if (options.project) {
    args.push(`--project=${options.project}`);
  }

  return args;
}

function parseJSONReport(stdout: string, _stderr: string): TestRunResult[] {
  try {
    const jsonStart = stdout.indexOf("{");
    if (jsonStart === -1) return [];

    const report = JSON.parse(stdout.slice(jsonStart)) as {
      suites?: Array<{
        file?: string;
        specs?: Array<{
          ok?: boolean;
          tests?: Array<{
            results?: Array<{
              status?: string;
              error?: { message?: string; stack?: string };
              duration?: number;
            }>;
          }>;
        }>;
      }>;
    };

    const results: TestRunResult[] = [];

    for (const suite of report.suites ?? []) {
      const filePath = suite.file ?? "";
      for (const spec of suite.specs ?? []) {
        if (!spec.ok) {
          const errors: TestError[] = [];
          for (const test of spec.tests ?? []) {
            for (const result of test.results ?? []) {
              if (result.error) {
                const parsed = parseTestErrors(
                  `${result.error.message ?? ""}\n${result.error.stack ?? ""}`,
                  filePath
                );
                errors.push(...parsed);
              }
            }
          }

          results.push({
            passed: false,
            filePath,
            errors,
            stdout: "",
            stderr: "",
            duration: 0,
          });
        }
      }
    }

    return results;
  } catch {
    return [];
  }
}
