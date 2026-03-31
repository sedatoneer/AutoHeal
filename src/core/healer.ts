import path from "path";
import type {
  AutoHealConfig,
  HealContext,
  HealResult,
  PreviousFix,
  TestRunResult,
} from "../types";
import { runTestFile } from "./runner";
import { applyFix, validateSyntax } from "./patcher";
import { captureFromPage } from "../dom/capture";
import { createLLMProvider } from "../llm/provider";
import { buildHealPrompt } from "../llm/prompts";
import { parseFixSuggestion } from "../llm/parser";
import { readFile, backupFile, restoreBackup, removeBackup } from "../utils/fs";
import {
  isGitRepo,
  stageFile,
  commitChanges,
  getRepoRoot,
} from "../utils/git";
import { logger } from "../utils/logger";
import { chromium } from "@playwright/test";
import { AutoHealError } from "../types/errors";

export async function healTestFile(
  filePath: string,
  config: AutoHealConfig,
  onProgress?: (message: string) => void
): Promise<HealResult> {
  const start = Date.now();
  const absolutePath = path.resolve(filePath);
  const previousFixes: PreviousFix[] = [];

  const report = (msg: string): void => {
    logger.debug(msg);
    onProgress?.(msg);
  };

  report(`Starting heal for: ${absolutePath}`);

  let backupPath: string | undefined;
  if (config.heal.backupOriginal) {
    backupPath = await backupFile(absolutePath);
    report(`Backup created at: ${backupPath}`);
  }

  try {
    for (let attempt = 1; attempt <= config.heal.maxRetries; attempt++) {
      report(`Attempt ${attempt} of ${config.heal.maxRetries}`);

      const runResult = await runTestFile(absolutePath, {
        configPath: config.playwright.configPath,
        timeout: config.playwright.timeout,
      });

      if (runResult.passed) {
        if (attempt > 1) {
          report("Test passed after previous fix was applied.");

          const duration = Date.now() - start;
          let committed = false;
          let commitHash: string | undefined;

          if (config.heal.commitOnSuccess && !config.heal.dryRun) {
            const result = await tryCommitFix(absolutePath, attempt);
            committed = result.committed;
            commitHash = result.hash;
          }

          if (backupPath) await removeBackup(absolutePath);

          return {
            success: true,
            filePath: absolutePath,
            attempts: attempt - 1,
            finalFix: previousFixes[previousFixes.length - 1]?.suggestion,
            committed,
            commitHash,
            totalDuration: duration,
          };
        }

        report("Test already passes. No healing needed.");
        if (backupPath) await removeBackup(absolutePath);

        return {
          success: true,
          filePath: absolutePath,
          attempts: 0,
          totalDuration: Date.now() - start,
        };
      }

      const primaryError = runResult.errors[0];
      if (!primaryError) {
        throw new AutoHealError("Test failed but no errors were captured.");
      }

      report(`Captured error: ${primaryError.type} — ${primaryError.message.slice(0, 80)}`);

      const domSnapshot = await captureDOM(runResult, config);
      const testCode = await readFile(absolutePath);

      const context: HealContext = {
        testFilePath: absolutePath,
        testCode,
        error: primaryError,
        domSnapshot,
        previousFixes,
      };

      report("Sending context to LLM for fix suggestion...");
      const provider = createLLMProvider(config.llm);
      const prompt = buildHealPrompt(context);
      const rawResponse = await provider.complete(prompt);

      report("Parsing LLM response...");
      const suggestion = parseFixSuggestion(rawResponse, absolutePath);

      if (!suggestion || suggestion.changes.length === 0) {
        report("LLM returned no actionable changes.");
        previousFixes.push({ attempt, suggestion: suggestion ?? { explanation: "No fix", changes: [], confidence: 0 }, result: "failed" });
        continue;
      }

      report(`Applying fix: ${suggestion.explanation.slice(0, 100)}`);

      if (!config.heal.dryRun) {
        const appliedDiff = await applyFix(suggestion, false);
        const updatedCode = await readFile(absolutePath);
        const syntaxOk = validateSyntax(absolutePath, updatedCode);

        if (!syntaxOk) {
          report("Applied fix introduced syntax errors. Reverting...");
          if (backupPath) await restoreBackup(absolutePath);
          previousFixes.push({ attempt, suggestion, result: "failed" });
          continue;
        }

        previousFixes.push({ attempt, suggestion, result: "failed" });
        report("Fix applied. Re-running test to verify...");
      } else {
        report("[dry-run] Would apply fix but skipping actual write.");
        previousFixes.push({ attempt, suggestion, result: "failed" });
      }
    }

    report(`Exhausted ${config.heal.maxRetries} attempts without success.`);
    if (backupPath) await restoreBackup(absolutePath);

    return {
      success: false,
      filePath: absolutePath,
      attempts: config.heal.maxRetries,
      totalDuration: Date.now() - start,
    };
  } catch (err) {
    if (backupPath) {
      await restoreBackup(absolutePath).catch(() => undefined);
    }

    throw err;
  }
}

async function captureDOM(
  runResult: TestRunResult,
  config: AutoHealConfig
): Promise<HealContext["domSnapshot"]> {
  try {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();

    const urlMatch = runResult.stdout.match(/https?:\/\/[^\s'"]+/);
    if (urlMatch) {
      await page.goto(urlMatch[0], {
        timeout: config.playwright.timeout,
        waitUntil: "domcontentloaded",
      });
    }

    const { captureFromPage: capture } = await import("../dom/capture");
    const snapshot = await capture(page);
    await browser.close();
    return snapshot;
  } catch {
    return {
      url: "",
      title: "",
      html: "",
      simplified: "DOM capture unavailable — server may not be running.",
      interactiveElements: [],
      timestamp: Date.now(),
    };
  }
}

async function tryCommitFix(
  filePath: string,
  attempt: number
): Promise<{ committed: boolean; hash?: string }> {
  try {
    const dir = path.dirname(filePath);
    const isRepo = await isGitRepo(dir);

    if (!isRepo) return { committed: false };

    const repoRoot = await getRepoRoot(dir);
    await stageFile(filePath);

    const fileName = path.basename(filePath);
    const message = `fix(tests): auto-heal ${fileName} after ${attempt} attempt${attempt > 1 ? "s" : ""}`;

    const hash = await commitChanges(message, repoRoot);
    return { committed: true, hash };
  } catch {
    return { committed: false };
  }
}
