import fs from "fs/promises";
import path from "path";
import type {
  AutoHealConfig,
  FixSuggestion,
  HealContext,
  HealResult,
  PreviousFix,
  TestRunResult,
} from "../types";
import { runTestFile } from "./runner";
import { hasValidSyntax, patchSource } from "./patcher";
import { findPolicyViolation } from "./policy";
import { captureDOMSnapshot } from "../dom/capture";
import { findPageUrl } from "../dom/page-url";
import { createLLMProvider, type ILLMProvider } from "../llm/provider";
import { SYSTEM_PROMPT, buildHealPrompt } from "../llm/prompts";
import { parseFixSuggestion } from "../llm/parser";
import { backupFile, readFile, removeBackup, writeFile } from "../utils/fs";
import { commitFile, getRepoRoot, isGitRepo } from "../utils/git";
import { logger } from "../utils/logger";
import { AutoHealError, ParseError, PatchError } from "../types/errors";

export interface HealOptions {
  onProgress?: (message: string) => void;
  /** Overrides the provider from the config. */
  provider?: ILLMProvider;
}

/**
 * Runs the test, asks the model for a patch, applies it and runs the test
 * again. Patches build on each other, because a test with two broken selectors
 * only reveals the second one after the first is fixed. If no attempt makes the
 * test pass, the original file is put back.
 */
export async function healTestFile(
  filePath: string,
  config: AutoHealConfig,
  options: HealOptions = {}
): Promise<HealResult> {
  const start = Date.now();
  const testFile = path.resolve(filePath);
  const report = (message: string): void => {
    logger.debug(message);
    options.onProgress?.(message);
  };
  const run = (): Promise<TestRunResult> =>
    runTestFile(testFile, {
      configPath: config.playwright.configPath,
      timeout: config.playwright.timeout,
    });

  report("Running the test...");
  let lastRun = await run();
  if (lastRun.passed) {
    report("Test already passes.");
    return { success: true, filePath: testFile, attempts: 0, totalDuration: Date.now() - start };
  }

  assertFixableByEditing(lastRun);

  const provider = options.provider ?? createLLMProvider(config.llm);
  const original = await readFile(testFile);
  const history: PreviousFix[] = [];
  let healed = false;

  if (config.heal.backupOriginal && !config.heal.dryRun) await backupFile(testFile);

  try {
    for (let attempt = 1; attempt <= config.heal.maxRetries; attempt++) {
      report(`Attempt ${attempt} of ${config.heal.maxRetries}: asking ${provider.modelName}`);

      const current = await readFile(testFile);
      const context = await buildContext(testFile, current, lastRun, history, config);
      const answer = await provider.complete(buildHealPrompt(context), {
        systemPrompt: SYSTEM_PROMPT,
      });

      const outcome = evaluateAnswer(answer, current, testFile);
      if ("rejected" in outcome) {
        report(`Patch rejected: ${outcome.rejected}`);
        history.push({ attempt, suggestion: outcome.suggestion, result: outcome.rejected });
        continue;
      }

      if (config.heal.dryRun) {
        report("Dry run: the patch was not written.");
        return {
          success: false,
          filePath: testFile,
          attempts: attempt,
          finalFix: outcome.suggestion,
          appliedDiff: outcome.diff,
          totalDuration: Date.now() - start,
        };
      }

      await writeFile(testFile, outcome.code);
      report("Patch applied, running the test again...");
      lastRun = await run();

      if (lastRun.passed) {
        healed = true;
        const commitHash = config.heal.commitOnSuccess
          ? await tryCommit(testFile, attempt)
          : undefined;

        return {
          success: true,
          filePath: testFile,
          attempts: attempt,
          finalFix: outcome.suggestion,
          appliedDiff: outcome.diff,
          committed: commitHash !== undefined,
          commitHash,
          totalDuration: Date.now() - start,
        };
      }

      history.push({
        attempt,
        suggestion: outcome.suggestion,
        result: "applied, but the test still fails",
      });
    }

    report(`No passing fix after ${config.heal.maxRetries} attempts.`);
    return {
      success: false,
      filePath: testFile,
      attempts: config.heal.maxRetries,
      totalDuration: Date.now() - start,
    };
  } finally {
    if (!config.heal.dryRun) {
      if (!healed) await fs.writeFile(testFile, original, "utf-8");
      await removeBackup(testFile);
    }
  }
}

/** Some failures have nothing to do with the test code, so no patch can help. */
function assertFixableByEditing(run: TestRunResult): void {
  const output = `${run.stdout}\n${run.stderr}`;

  if (output.includes("Executable doesn't exist")) {
    throw new AutoHealError("Playwright's browser is missing. Run `npx playwright install` first.");
  }
  if (/ERR_CONNECTION_REFUSED|ECONNREFUSED/.test(output)) {
    throw new AutoHealError("The page refused the connection. Is the app running?");
  }
}

type Outcome =
  | { suggestion: FixSuggestion; code: string; diff: string }
  | { suggestion: FixSuggestion; rejected: string };

/** Decides whether the model's answer may be written to disk. */
function evaluateAnswer(answer: string, source: string, testFile: string): Outcome {
  let suggestion: FixSuggestion = { explanation: "", changes: [], confidence: 0 };

  try {
    suggestion = parseFixSuggestion(answer, testFile);
    if (suggestion.changes.length === 0) {
      return { suggestion, rejected: "the model proposed no change" };
    }

    const { code, diff } = patchSource(source, suggestion, testFile);
    if (!hasValidSyntax(testFile, code)) {
      return { suggestion, rejected: "the patch breaks the file's syntax" };
    }

    const violation = findPolicyViolation(testFile, source, code);
    return violation ? { suggestion, rejected: violation } : { suggestion, code, diff };
  } catch (err) {
    if (err instanceof PatchError || err instanceof ParseError) {
      return { suggestion, rejected: err.message };
    }
    throw err;
  }
}

async function buildContext(
  testFilePath: string,
  testCode: string,
  run: TestRunResult,
  previousFixes: PreviousFix[],
  config: AutoHealConfig
): Promise<HealContext> {
  const error = run.errors.find((e) => e.type !== "unknown") ?? run.errors[0];
  if (!error) throw new AutoHealError("The test failed but no error could be read.");

  return {
    testFilePath,
    testCode,
    error,
    failureSnapshot: run.failureSnapshot,
    domSnapshot: await captureInitialPage(testCode, config),
    previousFixes,
  };
}

/**
 * The failure snapshot has roles and names but no ids, classes or test ids, so
 * the page is also loaded separately to collect attributes.
 */
async function captureInitialPage(
  testCode: string,
  config: AutoHealConfig
): Promise<HealContext["domSnapshot"]> {
  const url = await findPageUrl(testCode, config.playwright.configPath);
  if (!url) return undefined;

  try {
    return await captureDOMSnapshot(url, config.dom, config.playwright.timeout);
  } catch (err) {
    logger.debug(`DOM capture skipped: ${err instanceof Error ? err.message : String(err)}`);
    return undefined;
  }
}

async function tryCommit(testFile: string, attempts: number): Promise<string | undefined> {
  try {
    const dir = path.dirname(testFile);
    if (!(await isGitRepo(dir))) return undefined;

    const name = path.basename(testFile);
    const suffix = attempts === 1 ? "1 attempt" : `${attempts} attempts`;
    return await commitFile(testFile, `fix(tests): heal ${name} after ${suffix}`, await getRepoRoot(dir));
  } catch (err) {
    logger.warn(`Commit failed: ${err instanceof Error ? err.message : String(err)}`);
    return undefined;
  }
}
