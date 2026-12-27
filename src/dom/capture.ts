import { chromium } from "@playwright/test";
import type { DOMConfig, DOMSnapshot } from "../types";
import { DOMCaptureError } from "../types/errors";
import { extractInteractiveElements } from "./extractor";
import { simplifyDOM } from "./simplifier";

export async function captureDOMSnapshot(
  url: string,
  dom: DOMConfig,
  timeout: number = 30000
): Promise<DOMSnapshot> {
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "load", timeout });
    const html = await page.content();

    return {
      url: page.url(),
      title: await page.title(),
      html,
      simplified: simplifyDOM(html, dom.maxDepth, dom.maxNodes),
      interactiveElements: await extractInteractiveElements(page),
      timestamp: Date.now(),
    };
  } catch (err) {
    throw new DOMCaptureError(
      `Failed to capture DOM from ${url}: ${err instanceof Error ? err.message : String(err)}`
    );
  } finally {
    await browser.close();
  }
}
