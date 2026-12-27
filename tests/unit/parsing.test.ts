import path from "path";
import { describe, expect, it } from "vitest";
import { parseTestErrors } from "../../src/core/analyzer";
import { parseFailingFiles, toFileFilter } from "../../src/core/runner";
import { findPageUrl } from "../../src/dom/page-url";
import { simplifyDOM } from "../../src/dom/simplifier";
import { parseFixSuggestion } from "../../src/llm/parser";

describe("parseFixSuggestion", () => {
  const answer = { explanation: "renamed", changes: [{ oldCode: "a", newCode: "b" }] };

  it("reads plain JSON and fills in the test file", () => {
    expect(parseFixSuggestion(JSON.stringify(answer), "x.spec.ts").changes[0].filePath).toBe("x.spec.ts");
  });

  it("reads JSON inside a Markdown fence", () => {
    const fenced = `Here it is:\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``;
    expect(parseFixSuggestion(fenced, "x.spec.ts").explanation).toBe("renamed");
  });

  it("throws on prose and on broken JSON", () => {
    expect(() => parseFixSuggestion("I cannot help", "x.spec.ts")).toThrow(/valid JSON/);
    expect(() => parseFixSuggestion('{"explanation": }', "x.spec.ts")).toThrow(/parse/);
  });
});

describe("parseTestErrors", () => {
  it("classifies a refused connection", () => {
    const [error] = parseTestErrors(
      "Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:1/",
      "x.spec.ts"
    );
    expect(error.type).toBe("navigation_error");
  });
});

describe("parseFailingFiles", () => {
  it("finds failures nested in describe blocks and lists each file once", () => {
    const report = {
      config: { rootDir: path.resolve("/repo/tests") },
      suites: [
        {
          file: "a.spec.ts",
          specs: [{ ok: false }],
          suites: [{ file: "a.spec.ts", specs: [{ ok: false }] }],
        },
        { file: "b.spec.ts", specs: [], suites: [{ file: "b.spec.ts", specs: [{ ok: false }] }] },
        { file: "c.spec.ts", specs: [{ ok: true }] },
      ],
    };
    expect(parseFailingFiles(JSON.stringify(report))).toEqual([
      path.resolve("/repo/tests/a.spec.ts"),
      path.resolve("/repo/tests/b.spec.ts"),
    ]);
  });
});

describe("toFileFilter", () => {
  it("matches only the given file, including special characters", () => {
    const filter = new RegExp(toFileFilter("C:\\app (1)\\a.spec.ts"));
    expect(filter.test("C:/app (1)/a.spec.ts")).toBe(true);
    expect(filter.test("C:/app (1)/axspec.ts")).toBe(false);
  });
});

describe("findPageUrl", () => {
  it("returns absolute addresses and ignores templates", async () => {
    expect(await findPageUrl('page.goto("https://a.test/x")')).toBe("https://a.test/x");
    expect(await findPageUrl("page.goto(`${base}/x`)")).toBeUndefined();
    expect(await findPageUrl('page.goto("/x")')).toBeUndefined();
  });
});

describe("simplifyDOM", () => {
  it("keeps selector attributes and drops scripts", () => {
    const out = simplifyDOM('<body><script>secret()</script><button data-testid="buy" style="x">Buy</button></body>');
    expect(out).toContain('<button data-testid="buy">');
    expect(out).not.toContain("secret");
  });
});
