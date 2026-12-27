import { describe, expect, it } from "vitest";
import { createDefaultConfig } from "../../src/config/loader";
import { AutoHealConfigSchema } from "../../src/config/schema";

describe("configuration", () => {
  it("fills in every section when only the model is given", () => {
    const config = AutoHealConfigSchema.parse({ llm: { provider: "ollama", model: "m" } });
    expect(config.heal).toEqual({ maxRetries: 3, commitOnSuccess: false, backupOriginal: true, dryRun: false });
    expect(config.playwright.timeout).toBe(30000);
    expect(config.dom.maxNodes).toBe(500);
  });

  it("accepts the file written by config init", () => {
    expect(AutoHealConfigSchema.safeParse(createDefaultConfig()).success).toBe(true);
  });

  it("rejects an unknown provider", () => {
    expect(AutoHealConfigSchema.safeParse({ llm: { provider: "x", model: "m" } }).success).toBe(false);
  });
});
