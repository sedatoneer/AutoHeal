import { test, expect } from "@playwright/test";

// This is the expected result after AutoHeal fixes the broken selectors above
test.describe("Login flow", () => {
  test("should allow a user to log in", async ({ page }) => {
    await page.goto("https://example.com/login");

    // AutoHeal updated: data-testid matches actual DOM attribute
    await page.locator('[data-testid="sign-in-btn"]').click();

    // AutoHeal updated: ID matches actual input element
    await page.locator("#email-input").fill("user@example.com");
    await page.locator("#password-input").fill("secret123");

    // AutoHeal updated: matches actual button label
    await page.getByRole("button", { name: "Sign In" }).click();

    // AutoHeal updated: uses the current class name from DOM snapshot
    await expect(page.locator(".auth-success")).toBeVisible();
    await expect(page.locator(".auth-success")).toHaveText("Welcome back!");
  });

  test("should show validation error for invalid email", async ({ page }) => {
    await page.goto("https://example.com/login");

    // AutoHeal updated: correct test ID from live DOM
    await page.locator('[data-testid="input-email"]').fill("not-an-email");
    await page.getByRole("button", { name: "Sign In" }).click();

    // AutoHeal updated: class name from current DOM snapshot
    await expect(page.locator(".field-error")).toBeVisible();
    await expect(page.locator(".field-error")).toContainText("Invalid email");
  });
});
