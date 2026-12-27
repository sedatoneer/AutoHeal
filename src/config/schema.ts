import { z } from "zod";

const LLMProviderSchema = z.enum(["openai", "anthropic", "ollama"]);

const LLMConfigSchema = z.object({
  provider: LLMProviderSchema,
  model: z.string().min(1),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  maxTokens: z.number().int().min(256).max(32768).default(4096),
  temperature: z.number().min(0).max(2).optional(),
});

const PlaywrightConfigSchema = z.object({
  configPath: z.string().default("./playwright.config.ts"),
  timeout: z.number().int().min(1000).default(30000),
  retries: z.number().int().min(0).default(0),
});

const HealConfigSchema = z.object({
  maxRetries: z.number().int().min(1).max(10).default(3),
  commitOnSuccess: z.boolean().default(false),
  backupOriginal: z.boolean().default(true),
  dryRun: z.boolean().default(false),
});

const DOMConfigSchema = z.object({
  maxDepth: z.number().int().min(1).max(20).default(8),
  maxNodes: z.number().int().min(50).max(5000).default(500),
  includeStyles: z.boolean().default(false),
  includeHidden: z.boolean().default(false),
});

export const AutoHealConfigSchema = z.object({
  llm: LLMConfigSchema,
  playwright: PlaywrightConfigSchema.prefault({}),
  heal: HealConfigSchema.prefault({}),
  dom: DOMConfigSchema.prefault({}),
  reporters: z.array(z.enum(["terminal", "json"])).default(["terminal"]),
  outputDir: z.string().default(".autoheal-cache"),
});

export type ValidatedConfig = z.infer<typeof AutoHealConfigSchema>;
