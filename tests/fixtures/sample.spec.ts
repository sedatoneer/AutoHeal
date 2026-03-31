import { test, expect } from "@playwright/test";

// This test intentionally uses broken selectors to demonstrate AutoHeal
test.describe("Login flow", () => {
  test("should allow a user to log in", async ({ page }) => {
    await page.goto("https://example.com/login");

    // This selector is wrong — the button says "Sign In" not "Login"
    await page.locator('[data-testid="login-btn"]').click();

    // The input field ID changed from "email" to "email-input"
    await page.locator("#email").fill("user@example.com");
    await page.locator("#password").fill("secret123");

    // The submit button text changed
    await page.getByText("Submit").click();

    // The success message selector is outdated
    await expect(page.locator(".success-message")).toBeVisible();
    await expect(page.locator(".success-message")).toHaveText("Welcome back!");
  });

  test("should show validation error for invalid email", async ({ page }) => {
    await page.goto("https://example.com/login");

    // This attribute changed in the latest deploy
    await page.locator('[data-testid="email-field"]').fill("not-an-email");
    await page.getByRole("button", { name: "Sign In" }).click();

    // The error class was renamed
    await expect(page.locator(".input-error")).toBeVisible();
    await expect(page.locator(".input-error")).toContainText("Invalid email");
  });
});
