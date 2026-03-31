import { chromium, type Page } from "@playwright/test";
import type { DOMSnapshot, InteractiveElement } from "../types";
import { DOMCaptureError } from "../types/errors";
import { extractInteractiveElements } from "./extractor";
import { simplifyDOM } from "./simplifier";

export async function captureDOMSnapshot(
  url: string,
  timeout: number = 30000
): Promise<DOMSnapshot> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(url, { waitUntil: "networkidle", timeout });
    return await captureFromPage(page);
  } catch (err) {
    throw new DOMCaptureError(
      `Failed to capture DOM from ${url}: ${err instanceof Error ? err.message : String(err)}`
    );
  } finally {
    await browser.close();
  }
}

export async function captureFromPage(page: Page): Promise<DOMSnapshot> {
  try {
    const [url, title, html] = await Promise.all([
      page.url(),
      page.title(),
      page.content(),
    ]);

    const interactiveElements = await extractInteractiveElements(page);
    const simplified = simplifyDOM(html, 8, 500);

    return {
      url,
      title,
      html,
      simplified,
      interactiveElements,
      timestamp: Date.now(),
    };
  } catch (err) {
    throw new DOMCaptureError(
      `Failed to capture page state: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export async function captureScreenshot(
  page: Page,
  outputPath: string
): Promise<void> {
  await page.screenshot({ path: outputPath, fullPage: true });
}

export async function captureErrorState(
  page: Page,
  selector: string
): Promise<{ found: boolean; alternativeSelectors: string[] }> {
  const found = await page.locator(selector).count() > 0;

  if (!found) {
    const alternatives = await page.evaluate((sel) => {
      const results: string[] = [];

      const textMatch = sel.match(/text="([^"]+)"/);
      if (textMatch) {
        const text = textMatch[1];
        const elements = document.querySelectorAll("*");
        elements.forEach((el) => {
          if (el.textContent?.trim().includes(text)) {
            const tag = el.tagName.toLowerCase();
            const id = el.id ? `#${el.id}` : "";
            const cls = el.classList.length
              ? `.${Array.from(el.classList).join(".")}`
              : "";
            results.push(`${tag}${id}${cls}`);
          }
        });
      }

      return results.slice(0, 5);
    }, selector);

    return { found: false, alternativeSelectors: alternatives };
  }

  return { found: true, alternativeSelectors: [] };
}
