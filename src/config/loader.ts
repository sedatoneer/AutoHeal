import { cosmiconfig } from "cosmiconfig";
import path from "path";
import fs from "fs/promises";
import { AutoHealConfigSchema } from "./schema";
import type { AutoHealConfig } from "../types";
import { ConfigError } from "../types/errors";

const MODULE_NAME = "autoheal";

export async function loadConfig(
  configPath?: string,
  cwd: string = process.cwd()
): Promise<AutoHealConfig> {
  const explorer = cosmiconfig(MODULE_NAME, {
    searchPlaces: [
      `.${MODULE_NAME}rc`,
      `.${MODULE_NAME}rc.json`,
      `.${MODULE_NAME}rc.yaml`,
      `.${MODULE_NAME}rc.yml`,
      `${MODULE_NAME}.config.js`,
      `${MODULE_NAME}.config.ts`,
      "package.json",
    ],
  });

  try {
    let result;

    if (configPath) {
      const absolutePath = path.resolve(cwd, configPath);
      result = await explorer.load(absolutePath);
    } else {
      result = await explorer.search(cwd);
    }

    if (!result || result.isEmpty) {
      throw new ConfigError(
        "No AutoHeal configuration found. Run `autoheal config init` to create one."
      );
    }

    const parsed = AutoHealConfigSchema.safeParse(result.config);

    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
        .join("\n");
      throw new ConfigError(`Invalid configuration:\n${issues}`);
    }

    applyEnvironmentOverrides(parsed.data);

    return parsed.data as AutoHealConfig;
  } catch (err) {
    if (err instanceof ConfigError) {
      throw err;
    }
    throw new ConfigError(
      `Failed to load configuration: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

function applyEnvironmentOverrides(config: ReturnType<typeof AutoHealConfigSchema.parse>): void {
  if (process.env.OPENAI_API_KEY && config.llm.provider === "openai") {
    config.llm.apiKey = process.env.OPENAI_API_KEY;
  }

  if (process.env.ANTHROPIC_API_KEY && config.llm.provider === "anthropic") {
    config.llm.apiKey = process.env.ANTHROPIC_API_KEY;
  }

  if (process.env.AUTOHEAL_MODEL) {
    config.llm.model = process.env.AUTOHEAL_MODEL;
  }

  if (process.env.AUTOHEAL_DRY_RUN === "true") {
    config.heal.dryRun = true;
  }
}

export async function writeConfig(
  config: Partial<AutoHealConfig>,
  outputPath: string
): Promise<void> {
  const content = JSON.stringify(config, null, 2);
  await fs.writeFile(outputPath, content, "utf-8");
}

export async function setConfigValue(
  key: string,
  value: string,
  configPath: string
): Promise<void> {
  let existing: Record<string, unknown> = {};

  try {
    const raw = await fs.readFile(configPath, "utf-8");
    existing = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // file doesn't exist yet
  }

  const keys = key.split(".");
  let cursor: Record<string, unknown> = existing;

  for (let i = 0; i < keys.length - 1; i++) {
    const segment = keys[i];
    if (typeof cursor[segment] !== "object" || cursor[segment] === null) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }

  const lastKey = keys[keys.length - 1];
  cursor[lastKey] = parseConfigValue(value);

  await fs.writeFile(configPath, JSON.stringify(existing, null, 2), "utf-8");
}

function parseConfigValue(value: string): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  const num = Number(value);
  if (!isNaN(num) && value.trim() !== "") return num;
  return value;
}

export function getDefaultConfigPath(cwd: string = process.cwd()): string {
  return path.join(cwd, ".autohealrc.json");
}

export function createDefaultConfig(): Record<string, unknown> {
  return {
    llm: {
      provider: "openai",
      model: "gpt-4o",
      maxTokens: 4096,
      temperature: 0.2,
    },
    playwright: {
      configPath: "./playwright.config.ts",
      timeout: 30000,
      retries: 0,
    },
    heal: {
      maxRetries: 3,
      commitOnSuccess: true,
      backupOriginal: true,
      dryRun: false,
    },
    dom: {
      maxDepth: 8,
      maxNodes: 500,
      includeStyles: false,
      includeHidden: false,
    },
    reporters: ["terminal"],
    outputDir: ".autoheal-cache",
  };
}
