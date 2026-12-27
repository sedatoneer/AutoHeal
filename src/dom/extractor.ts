import type { Page } from "@playwright/test";
import type { InteractiveElement } from "../types";

export async function extractInteractiveElements(
  page: Page
): Promise<InteractiveElement[]> {
  return page.evaluate(() => {
    const interactiveTags = [
      "a",
      "button",
      "input",
      "select",
      "textarea",
      "form",
      "[role='button']",
      "[role='link']",
      "[role='checkbox']",
      "[role='radio']",
      "[data-testid]",
      "[data-cy]",
      "[data-test]",
    ];

    function getXPath(el: Element): string {
      if (el.id) return `//*[@id="${el.id}"]`;
      const parts: string[] = [];
      let current: Element | null = el;

      while (current && current.nodeType === Node.ELEMENT_NODE) {
        let index = 1;
        let sibling = current.previousElementSibling;

        while (sibling) {
          if (sibling.tagName === current.tagName) index++;
          sibling = sibling.previousElementSibling;
        }

        parts.unshift(
          `${current.tagName.toLowerCase()}[${index}]`
        );
        current = current.parentElement;
      }

      return `/${parts.join("/")}`;
    }

    function getCSSPath(el: Element): string {
      if (el.id) return `#${el.id}`;
      const parts: string[] = [];
      let current: Element | null = el;

      while (current && current !== document.body) {
        let selector = current.tagName.toLowerCase();

        if (current.id) {
          selector = `#${current.id}`;
          parts.unshift(selector);
          break;
        }

        if (current.classList.length) {
          selector += `.${Array.from(current.classList).slice(0, 2).join(".")}`;
        }

        parts.unshift(selector);
        current = current.parentElement;
      }

      return parts.join(" > ");
    }

    const seen = new Set<Element>();
    const elements: InteractiveElement[] = [];

    const allElements = document.querySelectorAll(interactiveTags.join(","));

    allElements.forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);

      const htmlEl = el as HTMLElement;
      const input = el as HTMLInputElement;

      const rect = htmlEl.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0;

      if (!visible) return;

      elements.push({
        tag: el.tagName.toLowerCase(),
        type: input.type ?? undefined,
        id: el.id || undefined,
        classes: Array.from(el.classList),
        text: htmlEl.textContent?.trim().slice(0, 100) || undefined,
        placeholder: input.placeholder || undefined,
        name: input.name || undefined,
        href: (el as HTMLAnchorElement).href || undefined,
        ariaLabel: el.getAttribute("aria-label") ?? undefined,
        testId:
          el.getAttribute("data-testid") ??
          el.getAttribute("data-cy") ??
          el.getAttribute("data-test") ??
          undefined,
        xpath: getXPath(el),
        cssPath: getCSSPath(el),
      });
    });

    return elements.slice(0, 200);
  });
}

export function filterRelevantElements(
  elements: InteractiveElement[],
  failedSelector: string
): InteractiveElement[] {
  const selectorLower = failedSelector.toLowerCase();

  const scored = elements.map((el) => {
    let score = 0;

    if (el.testId && selectorLower.includes(el.testId.toLowerCase())) score += 10;
    if (el.id && selectorLower.includes(el.id.toLowerCase())) score += 8;
    if (el.text && selectorLower.includes(el.text.toLowerCase())) score += 6;
    if (el.ariaLabel && selectorLower.includes(el.ariaLabel.toLowerCase())) score += 5;
    if (el.placeholder && selectorLower.includes(el.placeholder.toLowerCase())) score += 4;

    const tagMatch = selectorLower.match(/^[a-z]+/);
    if (tagMatch && el.tag === tagMatch[0]) score += 2;

    return { element: el, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.element)
    .slice(0, 20);
}
