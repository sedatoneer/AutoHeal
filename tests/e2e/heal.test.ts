import { execFileSync } from "child_process";
import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { describe, expect, it as base } from "vitest";
import { healTestFile } from "../../src/core/healer";
import { findFailingTestFiles } from "../../src/core/runner";
import type { ILLMProvider } from "../../src/llm/provider";
import type { AutoHealConfig } from "../../src/types";

// These tests run the real Playwright CLI against a real page. Only the model
// is replaced, by a provider that returns prepared answers.

// Long enough for a browser to start on a slow CI machine.
const TIMEOUT = process.env.CI ? 10_000 : 3000;

const PAGE = `<!doctype html><title>Login</title>
<label>Email <input id="email-input"></label>
<button data-testid="sign-in" onclick="document.querySelector('#msg').hidden = false">Sign in</button>
<p id="msg" hidden>Welcome back</p>`;

const it = base.extend<{ dir: string }>({
  dir: async ({}, use) => {
    const root = path.join(__dirname, "..", ".tmp");
    await fs.mkdir(root, { recursive: true });
    const dir = await fs.mkdtemp(path.join(root, "heal "));
    await fs.writeFile(path.join(dir, "login.html"), PAGE);
    await use(dir);
    await fs.rm(dir, { recursive: true, force: true });
  },
});

function spec(dir: string, emailSelector: string, buttonId: string): string {
  return `import { test, expect } from "@playwright/test";

test.describe("login", () => {
  test("signs in", async ({ page }) => {
    await page.goto("${pathToFileURL(path.join(dir, "login.html")).href}");
    await page.locator("${emailSelector}").fill("a@b.co");
    await page.getByTestId("${buttonId}").click();
    await expect(page.locator("#msg")).toHaveText("Welcome back", { timeout: 1000 });
  });
});
`;
}

function scripted(...answers: Array<[oldCode: string, newCode: string, filePath?: string]>) {
  const prompts: string[] = [];
  const provider: ILLMProvider = {
    providerName: "scripted",
    modelName: "scripted",
    complete: (prompt) => {
      const [oldCode, newCode, filePath] = answers[Math.min(prompts.length, answers.length - 1)];
      prompts.push(prompt);
      return Promise.resolve(
        JSON.stringify({ explanation: "fix", confidence: 1, changes: [{ oldCode, newCode, filePath }] })
      );
    },
  };
  return { provider, prompts };
}

function config(dir: string, heal: Partial<AutoHealConfig["heal"]> = {}): AutoHealConfig {
  return {
    llm: { provider: "ollama", model: "unused", maxTokens: 1024 },
    playwright: { configPath: path.join(dir, "playwright.config.ts"), timeout: TIMEOUT, retries: 0 },
    heal: { maxRetries: 2, commitOnSuccess: false, backupOriginal: true, dryRun: false, ...heal },
    dom: { maxDepth: 8, maxNodes: 500, includeStyles: false, includeHidden: false },
    reporters: [],
    outputDir: dir,
  };
}

describe.concurrent("healTestFile", () => {
  it("fixes a renamed test id on the only allowed attempt", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(testFile, spec(dir, "#email-input", "login-btn"));
    const { provider, prompts } = scripted(["login-btn", "sign-in"]);

    const result = await healTestFile(testFile, config(dir, { maxRetries: 1 }), { provider });

    expect(result).toMatchObject({ success: true, attempts: 1 });
    expect(await fs.readFile(testFile, "utf-8")).toBe(spec(dir, "#email-input", "sign-in"));
    expect(await fs.readdir(dir)).not.toContain("login.spec.ts.autoheal.bak");
    // The model sees the page at the moment of failure and the real attributes.
    expect(prompts[0]).toContain("PAGE WHEN THE TEST FAILED");
    expect(prompts[0]).toContain('data-testid="sign-in"');
  });

  it("fixes two broken selectors, one per attempt", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(testFile, spec(dir, "#email", "login-btn"));
    const { provider, prompts } = scripted(['"#email"', '"#email-input"'], ["login-btn", "sign-in"]);

    const result = await healTestFile(testFile, config(dir), { provider });

    expect(result).toMatchObject({ success: true, attempts: 2 });
    expect(prompts[1]).toContain("applied, but the test still fails");
  });

  it("restores the file when no attempt works", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    const original = spec(dir, "#email-input", "login-btn");
    await fs.writeFile(testFile, original);
    const { provider } = scripted(["login-btn", "wrong"], ["wrong", "still-wrong"]);

    const result = await healTestFile(testFile, config(dir), { provider });

    expect(result).toMatchObject({ success: false, attempts: 2 });
    expect(await fs.readFile(testFile, "utf-8")).toBe(original);
  });

  it("does not accept a patch that deletes the assertion", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    const original = spec(dir, "#email-input", "login-btn");
    await fs.writeFile(testFile, original);
    const body = original.slice(original.indexOf("    await page.getByTestId"), original.indexOf("  });\n});"));
    const { provider, prompts } = scripted([body, "// nothing left to check"]);

    const result = await healTestFile(testFile, config(dir), { provider });

    expect(result.success).toBe(false);
    expect(prompts[1]).toContain("patch removes an assertion");
    expect(await fs.readFile(testFile, "utf-8")).toBe(original);
  });

  it("does not write outside the test file", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(testFile, spec(dir, "#email-input", "login-btn"));
    const page = path.join(dir, "login.html");
    const { provider } = scripted(["sign-in", "login-btn", page]);

    const result = await healTestFile(testFile, config(dir, { maxRetries: 1 }), { provider });

    expect(result.success).toBe(false);
    expect(await fs.readFile(page, "utf-8")).toBe(PAGE);
  });

  it("shows the diff but writes nothing in a dry run", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    const original = spec(dir, "#email-input", "login-btn");
    await fs.writeFile(testFile, original);
    const { provider } = scripted(["login-btn", "sign-in"]);

    const result = await healTestFile(testFile, config(dir, { dryRun: true }), { provider });

    expect(result.appliedDiff).toContain('+    await page.getByTestId("sign-in").click();');
    expect(await fs.readFile(testFile, "utf-8")).toBe(original);
  });

  it("commits only the healed file", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf-8" });
    git("init", "-q");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    await fs.writeFile(testFile, spec(dir, "#email-input", "login-btn"));
    git("add", ".");
    git("commit", "-qm", "init");
    await fs.writeFile(path.join(dir, "other.txt"), "staged by the user");
    git("add", "other.txt");

    const { provider } = scripted(["login-btn", "sign-in"]);
    const result = await healTestFile(testFile, config(dir, { commitOnSuccess: true }), { provider });

    expect(result.committed).toBe(true);
    expect(git("show", "--name-only", "--format=").trim()).toBe("login.spec.ts");
    expect(git("diff", "--cached", "--name-only").trim()).toBe("other.txt");
  });

  it("does not ask the model when the app is not running", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(
      testFile,
      'import { test } from "@playwright/test";\ntest("home", async ({ page }) => { await page.goto("http://127.0.0.1:49151/"); });\n'
    );
    const { provider, prompts } = scripted(["a", "b"]);

    await expect(healTestFile(testFile, config(dir), { provider })).rejects.toThrow(/Is the app running/);
    expect(prompts).toHaveLength(0);
  });

  it("leaves a passing test alone and never calls the model", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(testFile, spec(dir, "#email-input", "sign-in"));
    const { provider, prompts } = scripted(["a", "b"]);

    expect(await healTestFile(testFile, config(dir), { provider })).toMatchObject({ success: true, attempts: 0 });
    expect(prompts).toHaveLength(0);
  });
});

describe("findFailingTestFiles", () => {
  it("finds a failing test inside a describe block", async ({ dir }) => {
    const testFile = path.join(dir, "login.spec.ts");
    await fs.writeFile(testFile, spec(dir, "#email-input", "login-btn").replace("await page.goto", `test.setTimeout(${TIMEOUT}); await page.goto`));
    await fs.writeFile(path.join(dir, "ok.spec.ts"), 'import { test } from "@playwright/test";\ntest("ok", () => {});\n');

    expect(await findFailingTestFiles(dir)).toEqual([testFile]);
  });
});
