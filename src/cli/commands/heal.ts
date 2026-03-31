import path from "path";
import type { Command } from "commander";
import { loadConfig } from "../../config/loader";
import { healTestFile } from "../../core/healer";
import { runAllFailingTests } from "../../core/runner";
import { findTestFiles } from "../../utils/fs";
import { TerminalReporter } from "../../reporters/terminal";
import { JSONReporter } from "../../reporters/json";
import type { HealResult } from "../../types";
import { logger } from "../../utils/logger";

interface HealOptions {
  config?: string;
  all?: boolean;
  watch?: boolean;
  dryRun?: boolean;
  maxRetries?: string;
  provider?: string;
  model?: string;
  json?: boolean;
  verbose?: boolean;
}

export function registerHealCommand(program: Command): void {
  program
    .command("heal [file]")
    .description("Analyze and automatically fix a failing Playwright test")
    .option("-c, --config <path>", "Path to .autohealrc.json config file")
    .option("--all", "Heal all failing tests in the project")
    .option("--watch", "Watch for file changes and heal on failure")
    .option("--dry-run", "Preview fixes without writing changes")
    .option("--max-retries <n>", "Maximum number of LLM attempts per test")
    .option("--provider <name>", "Override LLM provider (openai|anthropic|ollama)")
    .option("--model <name>", "Override LLM model name")
    .option("--json", "Output results as JSON")
    .option("-v, --verbose", "Enable verbose debug logging")
    .action(async (file: string | undefined, options: HealOptions) => {
      if (options.verbose) logger.setLevel("debug");

      try {
        const config = await loadConfig(options.config);

        if (options.dryRun) config.heal.dryRun = true;
        if (options.maxRetries) config.heal.maxRetries = parseInt(options.maxRetries, 10);
        if (options.provider) config.llm.provider = options.provider as typeof config.llm.provider;
        if (options.model) config.llm.model = options.model;

        const terminal = new TerminalReporter();
        const jsonReporter = options.json ? new JSONReporter(config.outputDir) : null;

        if (options.all) {
          await healAllFailing(config, terminal, jsonReporter);
        } else if (file) {
          const absolutePath = path.resolve(file);
          await healSingle(absolutePath, config, terminal, jsonReporter);
        } else {
          console.error(
            'Specify a test file or use --all. Example: autoheal heal tests/login.spec.ts'
          );
          process.exit(1);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\nError: ${message}`);
        process.exit(1);
      }
    });
}

async function healSingle(
  filePath: string,
  config: Parameters<typeof healTestFile>[1],
  terminal: TerminalReporter,
  jsonReporter: JSONReporter | null
): Promise<void> {
  terminal.reportHealStart(filePath);
  terminal.startSpinner("Running test to capture failures...");

  let attempt = 0;

  const result = await healTestFile(filePath, config, (message) => {
    if (message.startsWith("Attempt")) {
      attempt++;
      terminal.updateSpinner(`${message}`);
    } else {
      terminal.updateSpinner(message);
    }
  });

  if (result.success) {
    terminal.succeedSpinner("Test healed successfully");
  } else {
    terminal.failSpinner("Could not heal test");
  }

  terminal.reportHealResult(result);

  if (jsonReporter) {
    const reportPath = await jsonReporter.writeHealReport(result);
    console.log(`JSON report: ${reportPath}`);
  }

  process.exit(result.success ? 0 : 1);
}

async function healAllFailing(
  config: Parameters<typeof healTestFile>[1],
  terminal: TerminalReporter,
  jsonReporter: JSONReporter | null
): Promise<void> {
  terminal.startSpinner("Discovering failing tests...");

  const failingTests = await runAllFailingTests(process.cwd(), {
    configPath: config.playwright.configPath,
  });

  if (failingTests.length === 0) {
    terminal.succeedSpinner("All tests are passing — nothing to heal.");
    return;
  }

  terminal.updateSpinner(`Found ${failingTests.length} failing test(s). Starting heal...`);

  const results: HealResult[] = [];

  for (const test of failingTests) {
    if (!test.filePath) continue;

    terminal.updateSpinner(`Healing: ${path.basename(test.filePath)}`);
    const result = await healTestFile(test.filePath, config);
    results.push(result);
  }

  const passed = results.filter((r) => r.success).length;
  const failed = results.length - passed;

  if (failed === 0) {
    terminal.succeedSpinner(`Healed all ${passed} failing test(s)`);
  } else {
    terminal.warnSpinner(`Healed ${passed}/${results.length} test(s). ${failed} could not be fixed.`);
  }

  for (const result of results) {
    terminal.reportHealResult(result);
    if (jsonReporter) {
      await jsonReporter.writeHealReport(result);
    }
  }

  process.exit(failed > 0 ? 1 : 0);
}
