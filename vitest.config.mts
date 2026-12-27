import { defineConfig } from "vitest/config";

const ci = Boolean(process.env.CI);

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: ci ? 180_000 : 60_000,
    // Each end-to-end test starts its own browser several times.
    maxConcurrency: ci ? 2 : 5,
    reporters: ci ? ["default", "github-actions"] : ["default"],
  },
});
