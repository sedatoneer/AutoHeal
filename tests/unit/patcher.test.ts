import { describe, expect, it } from "vitest";
import { hasValidSyntax, patchSource } from "../../src/core/patcher";
import type { FileChange } from "../../src/types";

const FILE = "/project/tests/login.spec.ts";

const fix = (...changes: Array<Partial<FileChange>>) => ({
  explanation: "test",
  confidence: 1,
  changes: changes.map((change) => ({
    filePath: FILE,
    oldCode: "",
    newCode: "",
    lineStart: 0,
    lineEnd: 0,
    ...change,
  })),
});

describe("patchSource", () => {
  it("replaces the exact code and returns a diff", () => {
    const { code, diff } = patchSource('click("#old");\n', fix({ oldCode: "#old", newCode: "#new" }), FILE);
    expect(code).toBe('click("#new");\n');
    expect(diff).toContain('+click("#new");');
  });

  it("keeps $ sequences in the new code literal", () => {
    const { code } = patchSource("price();", fix({ oldCode: "price()", newCode: 'text("$& $1 $$")' }), FILE);
    expect(code).toBe('text("$& $1 $$");');
  });

  it("matches multi-line code in files with Windows line endings", () => {
    const { code } = patchSource("a();\r\nb();\r\n", fix({ oldCode: "a();\nb();", newCode: "c();\nd();" }), FILE);
    expect(code).toBe("c();\r\nd();\r\n");
  });

  it("refuses to edit any file other than the failing test", () => {
    expect(() =>
      patchSource("a();", fix({ filePath: "/project/src/app.ts", oldCode: "a", newCode: "b" }), FILE)
    ).toThrow(/only the failing test file/);
  });

  it("rejects code that is not in the file, even when a line number is given", () => {
    expect(() =>
      patchSource("a();\nb();", fix({ oldCode: "missing()", newCode: "x()", lineStart: 1, lineEnd: 1 }), FILE)
    ).toThrow(/not found/);
  });

  it("uses lineStart to choose between repeated matches and rejects a tie", () => {
    const source = "go();\ngo();\n";
    expect(patchSource(source, fix({ oldCode: "go()", newCode: "stop()", lineStart: 2 }), FILE).code).toBe(
      "go();\nstop();\n"
    );
    expect(() => patchSource(source, fix({ oldCode: "go()", newCode: "stop()" }), FILE)).toThrow(/2 places/);
  });

  it("rejects a change that changes nothing", () => {
    expect(() => patchSource("a();", fix({ oldCode: "a()", newCode: "a()" }), FILE)).toThrow(/does not alter/);
  });
});

describe("hasValidSyntax", () => {
  it("accepts a normal Playwright test whose imports cannot be resolved", () => {
    const source = `import { test, expect } from "@playwright/test";
test("home", async ({ page }) => { await expect(page.locator("h1")).toBeVisible(); });`;
    expect(hasValidSyntax("home.spec.ts", source)).toBe(true);
  });

  it("rejects unbalanced code", () => {
    expect(hasValidSyntax("home.spec.ts", 'test("home", async () => {')).toBe(false);
  });
});
