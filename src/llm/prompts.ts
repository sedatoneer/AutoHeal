import type { HealContext, InteractiveElement } from "../types";
import { truncateForLLM } from "../dom/simplifier";

export const SYSTEM_PROMPT = `You are an expert Playwright test engineer specializing in debugging and fixing broken E2E tests.

Your task is to analyze a failing Playwright test, understand why it is failing, and provide a precise fix.

You MUST respond in the following JSON format — nothing else, no markdown fences, no explanation outside JSON:

{
  "explanation": "A concise explanation of why the test is failing and what the fix does",
  "confidence": 0.9,
  "changes": [
    {
      "filePath": "/absolute/path/to/test.spec.ts",
      "oldCode": "the exact code to replace",
      "newCode": "the replacement code",
      "lineStart": 12,
      "lineEnd": 14
    }
  ]
}

Rules:
- oldCode must be an exact substring of the provided test code
- Prefer updating selectors using getByRole, getByLabel, getByText, or data-testid attributes
- Do not change test logic. Patches that remove a test or an assertion, or that add skip, fixme, fail or only, are rejected
- If oldCode appears more than once, lineStart must be the line where the right one begins
- Make the minimal change necessary to fix the test
- confidence should be a float between 0 and 1 reflecting how certain you are
- If you cannot determine a fix, return changes as an empty array with explanation`;

export function buildHealPrompt(context: HealContext): string {
  const { testFilePath, testCode, error, failureSnapshot, domSnapshot, previousFixes } =
    context;

  const failureSection = failureSnapshot
    ? `\n\nPAGE WHEN THE TEST FAILED:\n${truncateForLLM(failureSnapshot, 6000)}`
    : "";

  const domSection = domSnapshot?.simplified
    ? `\n\nPAGE ON FIRST LOAD (simplified DOM):\n${truncateForLLM(domSnapshot.simplified, 4000)}`
    : "";

  const interactiveSection =
    domSnapshot && domSnapshot.interactiveElements.length > 0
      ? `\n\nINTERACTIVE ELEMENTS ON PAGE:\n${formatInteractiveElements(domSnapshot.interactiveElements)}`
      : "";

  const previousSection =
    previousFixes.length > 0
      ? `\n\nPREVIOUS ATTEMPTS:\n${formatPreviousFixes(previousFixes)}`
      : "";

  return `TEST FILE: ${testFilePath}

TEST CODE:
\`\`\`typescript
${testCode}
\`\`\`

FAILING ERROR:
Type: ${error.type}
Message: ${error.message}
Location: ${error.location.file}:${error.location.line}:${error.location.column}
${error.selector ? `Failed Selector: ${error.selector}` : ""}

FULL STACK TRACE:
${truncateForLLM(error.stack, 2000)}
${failureSection}${domSection}${interactiveSection}${previousSection}

Analyze the failure and provide a JSON fix following the format defined above.`;
}

export function buildAnalysisPrompt(
  testCode: string,
  testFilePath: string,
  errorOutput: string
): string {
  return `TEST FILE: ${testFilePath}

TEST CODE:
\`\`\`typescript
${testCode}
\`\`\`

ERROR OUTPUT:
${truncateForLLM(errorOutput, 3000)}

Analyze all errors in this test file and provide a single unified fix that addresses all issues. Return JSON as specified.`;
}

function formatInteractiveElements(
  elements: InteractiveElement[]
): string {
  return elements
    .slice(0, 30)
    .map((el) => {
      const parts = [`<${el.tag}`];
      if (el.id) parts.push(`id="${el.id}"`);
      if (el.testId) parts.push(`data-testid="${el.testId}"`);
      if (el.ariaLabel) parts.push(`aria-label="${el.ariaLabel}"`);
      if (el.type) parts.push(`type="${el.type}"`);
      if (el.name) parts.push(`name="${el.name}"`);
      if (el.placeholder) parts.push(`placeholder="${el.placeholder}"`);
      if (el.text) parts.push(`[text: "${el.text.slice(0, 50)}"]`);
      return parts.join(" ") + ">";
    })
    .join("\n");
}

function formatPreviousFixes(
  fixes: HealContext["previousFixes"]
): string {
  return fixes
    .map((f) => {
      const changesSummary = f.suggestion.changes
        .map((c) => `  - Changed: ${c.oldCode.slice(0, 60)} -> ${c.newCode.slice(0, 60)}`)
        .join("\n");
      return `Attempt ${f.attempt} (${f.result}):\n  ${f.suggestion.explanation}\n${changesSummary}`;
    })
    .join("\n\n");
}
