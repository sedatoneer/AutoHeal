import { spawn } from "child_process";
import fs from "fs/promises";
import { existsSync } from "fs";
import { createRequire } from "module";
import os from "os";
import path from "path";
import type { TestRunResult } from "../types";
import { parseTestErrors } from "./analyzer";
import { logger } from "../utils/logger";

interface RunOptions {
  configPath?: string;
  timeout?: number;
}

interface ProcessOutput {
  code: number | null;
  stdout: string;
  stderr: string;
}

export async function runTestFile(
  filePath: string,
  options: RunOptions = {}
): Promise<TestRunResult> {
  const start = Date.now();
  const { cwd, configArgs } = resolveProject(path.dirname(filePath), options);
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "autoheal-run-"));

  const args = [
    toFileFilter(filePath),
    "--reporter=list",
    `--output=${outputDir}`,
    ...configArgs,
  ];
  if (options.timeout) args.push(`--timeout=${options.timeout}`);

  try {
    const { code, stdout, stderr } = await runPlaywright(args, cwd);
    const passed = code === 0;

    return {
      passed,
      filePath,
      errors: passed ? [] : parseTestErrors(`${stdout}\n${stderr}`, filePath),
      stdout,
      stderr,
      failureSnapshot: passed ? undefined : await readErrorContext(outputDir),
      duration: Date.now() - start,
    };
  } finally {
    await fs.rm(outputDir, { recursive: true, force: true });
  }
}

export async function findFailingTestFiles(
  projectDir: string,
  options: RunOptions = {}
): Promise<string[]> {
  const { cwd, configArgs } = resolveProject(projectDir, options);
  const { stdout } = await runPlaywright(["--reporter=json", ...configArgs], cwd);
  return parseFailingFiles(stdout);
}

/**
 * Playwright treats positional arguments as regular expressions matched
 * against the test path, so separators and special characters need escaping.
 */
export function toFileFilter(filePath: string): string {
  const posixPath = filePath.replace(/\\/g, "/");
  return `${posixPath.replace(/[.*+?^${}()|[\]]/g, "\\$&")}$`;
}

function resolveProject(
  fallbackDir: string,
  options: RunOptions
): { cwd: string; configArgs: string[] } {
  if (options.configPath) {
    const configPath = path.resolve(options.configPath);
    if (existsSync(configPath)) {
      return {
        cwd: path.dirname(configPath),
        configArgs: [`--config=${configPath}`],
      };
    }
    logger.debug(`No Playwright config at ${configPath}, running without one.`);
  }

  return { cwd: fallbackDir, configArgs: [] };
}

/** Prefer the project's own Playwright so the browser versions match. */
function resolvePlaywrightCli(cwd: string): string {
  try {
    return createRequire(path.join(cwd, "noop.js")).resolve("@playwright/test/cli");
  } catch {
    return require.resolve("@playwright/test/cli");
  }
}

function runPlaywright(args: string[], cwd: string): Promise<ProcessOutput> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";

    const proc = spawn(process.execPath, [resolvePlaywrightCli(cwd), "test", ...args], {
      cwd,
      env: { ...process.env, CI: "true", FORCE_COLOR: "0" },
    });

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("close", (code) => resolve({ code, stdout, stderr }));
    proc.on("error", (err) =>
      resolve({ code: 1, stdout, stderr: `Error: ${err.message}` })
    );
  });
}

/**
 * On failure Playwright writes error-context.md, which holds an accessibility
 * snapshot of the page at the moment the test broke.
 */
async function readErrorContext(outputDir: string): Promise<string | undefined> {
  const entries = await fs.readdir(outputDir, { recursive: true }).catch(() => []);
  const contextFile = entries.find((entry) => entry.endsWith("error-context.md"));
  if (!contextFile) return undefined;

  return fs.readFile(path.join(outputDir, contextFile), "utf-8");
}

interface JSONSuite {
  file?: string;
  specs?: Array<{ ok?: boolean; file?: string }>;
  suites?: JSONSuite[];
}

export function parseFailingFiles(stdout: string): string[] {
  const jsonStart = stdout.indexOf("{");
  if (jsonStart === -1) return [];

  let report: { config?: { rootDir?: string }; suites?: JSONSuite[] };
  try {
    report = JSON.parse(stdout.slice(jsonStart)) as typeof report;
  } catch {
    return [];
  }

  const rootDir = report.config?.rootDir ?? process.cwd();
  const files = new Set<string>();

  // Tests inside describe() blocks are nested in suite.suites.
  const visit = (suite: JSONSuite): void => {
    for (const spec of suite.specs ?? []) {
      const file = spec.file ?? suite.file;
      if (!spec.ok && file) files.add(path.resolve(rootDir, file));
    }
    suite.suites?.forEach(visit);
  };
  report.suites?.forEach(visit);

  return [...files];
}

