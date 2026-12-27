import path from "path";
import type { Command } from "commander";
import { loadConfig } from "../../config/loader";
import { runTestFile } from "../../core/runner";
import { buildAnalysisResult } from "../../core/analyzer";
import { createLLMProvider } from "../../llm/provider";
import { SYSTEM_PROMPT, buildAnalysisPrompt } from "../../llm/prompts";
import { parseFixSuggestion } from "../../llm/parser";
import { readFile } from "../../utils/fs";
import { TerminalReporter } from "../../reporters/terminal";
import { JSONReporter } from "../../reporters/json";
import { logger } from "../../utils/logger";

interface AnalyzeOptions {
  config?: string;
  fix?: boolean;
  json?: boolean;
  verbose?: boolean;
}

export function registerAnalyzeCommand(program: Command): void {
  program
    .command("analyze [file]")
    .description(
      "Run a test, analyze why it is failing, and show suggested fixes without applying them"
    )
    .option("-c, --config <path>", "Path to .autohealrc.json config file")
    .option("--no-fix", "Skip LLM fix suggestion, only show error patterns")
    .option("--json", "Output analysis as JSON")
    .option("-v, --verbose", "Enable verbose debug logging")
    .action(async (file: string | undefined, options: AnalyzeOptions) => {
      if (options.verbose) logger.setLevel("debug");

      if (!file) {
        console.error("Specify a test file. Example: autoheal analyze tests/login.spec.ts");
        process.exit(1);
      }

      const absolutePath = path.resolve(file);
      const terminal = new TerminalReporter();

      try {
        const config = await loadConfig(options.config);
        const jsonReporter = options.json ? new JSONReporter(config.outputDir) : null;

        terminal.startSpinner("Running test to capture failures...");

        const runResult = await runTestFile(absolutePath, {
          configPath: config.playwright.configPath,
          timeout: config.playwright.timeout,
        });

        if (runResult.passed) {
          terminal.succeedSpinner("Test is currently passing — no issues to analyze.");
          return;
        }

        terminal.updateSpinner("Analyzing error patterns...");

        const combined = runResult.stdout + "\n" + runResult.stderr;
        const analysis = buildAnalysisResult(absolutePath, combined);

        if (options.fix !== false && analysis.errors.length > 0) {
          terminal.updateSpinner("Requesting fix suggestion from LLM...");

          try {
            const testCode = await readFile(absolutePath);
            const provider = createLLMProvider(config.llm);
            const prompt = buildAnalysisPrompt(testCode, absolutePath, combined);
            const rawResponse = await provider.complete(prompt, {
              systemPrompt: SYSTEM_PROMPT,
            });
            const suggestion = parseFixSuggestion(rawResponse, absolutePath);

            analysis.suggestedFixes = [suggestion];
          } catch (err) {
            terminal.warn(
              `LLM suggestion failed: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }

        terminal.warnSpinner(`Analysis complete — ${analysis.errors.length} error(s) found`);
        terminal.reportAnalysis(analysis);

        if (analysis.suggestedFixes.length > 0) {
          const fix = analysis.suggestedFixes[0];
          console.log(`\nSuggested fix (${Math.round(fix.confidence * 100)}% confidence):`);
          console.log(`  ${fix.explanation}\n`);

          fix.changes.forEach((change, i) => {
            console.log(`  Change ${i + 1}:`);
            console.log(`  - ${change.oldCode.trim().slice(0, 80)}`);
            console.log(`  + ${change.newCode.trim().slice(0, 80)}\n`);
          });

          console.log('Run `autoheal heal <file>` to apply these fixes automatically.');
        }

        if (jsonReporter) {
          const reportPath = await jsonReporter.writeAnalysisReport(analysis);
          console.log(`JSON report: ${reportPath}`);
        }

        process.exit(analysis.errors.length > 0 ? 1 : 0);
      } catch (err) {
        terminal.failSpinner("Analysis failed");
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\nError: ${message}`);
        process.exit(1);
      }
    });
}
