import { describe, expect, it } from "vitest";
import { findPolicyViolation } from "../../src/core/policy";

const wrap = (body: string, call = "test") =>
  `${call}("cart", async ({ page }) => { ${body} });`;
const check = (before: string, after: string) => findPolicyViolation("cart.spec.ts", before, after);

const BASE = wrap('await page.click("#buy"); await expect(page.locator("#total")).toHaveText("10");');

describe("findPolicyViolation", () => {
  it("allows a changed selector", () => {
    expect(check(BASE, BASE.replace("#buy", "#purchase"))).toBeNull();
  });

  it("rejects a removed assertion", () => {
    expect(check(BASE, wrap('await page.click("#buy");'))).toMatch(/removes an assertion/);
  });

  it("rejects an assertion that was only commented out", () => {
    expect(check(BASE, BASE.replace("await expect", "// await expect") + "\n});")).toMatch(/assertion/);
  });

  it("rejects a removed test", () => {
    expect(check(`${BASE}\n${BASE}`, BASE)).toMatch(/removes a test/);
  });

  it.each(["test.skip", "test.fixme", "test.fail", "test.only", "test.describe.skip"])(
    "rejects a new %s",
    (call) => {
      expect(check(BASE, `${BASE}\n${wrap("", call)}`)).toMatch(/disables or isolates/);
    }
  );
});
