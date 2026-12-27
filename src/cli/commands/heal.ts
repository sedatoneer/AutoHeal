import path from "path";
import type { Command } from "commander";
import { loadConfig } from "../../config/loader";
import { healTestFile } from "../../core/healer";
import { findFailingTestFiles } from "../../core/runner";
import { TerminalReporter } from "../../reporters/terminal";
import { JSONReporter } from "../../reporters/json";
import type { HealResult } from "../../types";
import { logger } from "../../utils/logger";

interface HealOptions {
  config?: string;
  all?: boolean;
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

  const result = await healTestFile(filePath, config, {
    onProgress: (message) => terminal.updateSpinner(message),
  });

  if (result.success) {
    terminal.succeedSpinner("Test healed successfully");
  } else if (result.appliedDiff) {
    terminal.succeedSpinner("Found a patch");
  } else {
    terminal.failSpinner("Could not heal test");
  }

  terminal.reportHealResult(result);

  if (jsonReporter) {
    const reportPath = await jsonReporter.writeHealReport(result);
    console.log(`JSON report: ${reportPath}`);
  }

  process.exit(result.success || result.appliedDiff ? 0 : 1);
}

async function healAllFailing(
  config: Parameters<typeof healTestFile>[1],
  terminal: TerminalReporter,
  jsonReporter: JSONReporter | null
): Promise<void> {
  terminal.startSpinner("Discovering failing tests...");

  const failingFiles = await findFailingTestFiles(process.cwd(), {
    configPath: config.playwright.configPath,
  });

  if (failingFiles.length === 0) {
    terminal.succeedSpinner("All tests are passing — nothing to heal.");
    return;
  }

  terminal.updateSpinner(`Found ${failingFiles.length} failing file(s). Starting heal...`);

  const results: HealResult[] = [];

  for (const file of failingFiles) {
    terminal.updateSpinner(`Healing: ${path.basename(file)}`);
    const result = await healTestFile(file, config);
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
