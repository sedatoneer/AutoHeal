import type { Command } from "commander";
import path from "path";
import {
  loadConfig,
  writeConfig,
  setConfigValue,
  getDefaultConfigPath,
  createDefaultConfig,
} from "../../config/loader";
import { fileExists } from "../../utils/fs";

interface ConfigOptions {
  config?: string;
}

export function registerConfigCommand(program: Command): void {
  const config = program
    .command("config")
    .description("Manage AutoHeal configuration");

  config
    .command("init")
    .description("Create a .autohealrc.json configuration file in the current directory")
    .option("--force", "Overwrite existing configuration")
    .action(async (options: { force?: boolean }) => {
      const configPath = getDefaultConfigPath();

      if (!options.force && (await fileExists(configPath))) {
        console.error(
          `Configuration already exists at ${configPath}\nUse --force to overwrite.`
        );
        process.exit(1);
      }

      const defaultConfig = createDefaultConfig();
      await writeConfig(defaultConfig as Parameters<typeof writeConfig>[0], configPath);

      console.log(`Configuration created at: ${configPath}`);
      console.log("\nNext steps:");
      console.log("  1. Set your LLM API key:");
      console.log("     export OPENAI_API_KEY=sk-...");
      console.log("  2. Run a heal:");
      console.log("     autoheal heal tests/my.spec.ts");
    });

  config
    .command("set <key> <value>")
    .description("Set a configuration value (supports dot notation, e.g. llm.model)")
    .option("-c, --config <path>", "Path to config file")
    .action(async (key: string, value: string, options: ConfigOptions) => {
      const configPath = options.config
        ? path.resolve(options.config)
        : getDefaultConfigPath();

      try {
        await setConfigValue(key, value, configPath);
        console.log(`Set ${key} = ${value} in ${configPath}`);
      } catch (err) {
        console.error(
          `Failed to set config: ${err instanceof Error ? err.message : String(err)}`
        );
        process.exit(1);
      }
    });

  config
    .command("show")
    .description("Display the current resolved configuration")
    .option("-c, --config <path>", "Path to config file")
    .action(async (options: ConfigOptions) => {
      try {
        const resolved = await loadConfig(options.config);
        const safe = {
          ...resolved,
          llm: {
            ...resolved.llm,
            apiKey: resolved.llm.apiKey
              ? `${resolved.llm.apiKey.slice(0, 8)}...`
              : undefined,
          },
        };
        console.log(JSON.stringify(safe, null, 2));
      } catch (err) {
        console.error(
          `Cannot load config: ${err instanceof Error ? err.message : String(err)}`
        );
        process.exit(1);
      }
    });
}
