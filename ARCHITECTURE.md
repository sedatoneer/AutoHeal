# AutoHeal Architecture

## Overview

AutoHeal is a CLI tool that orchestrates four distinct systems — a test runner, a DOM capture engine, an LLM abstraction layer, and an AST-based file patcher — to automatically repair broken Playwright E2E tests.

---

## Component Diagram

```
                         autoheal heal <file>
                                |
                                v
                    +-------------------+
                    |   CLI (commander) |
                    |   src/cli/        |
                    +--------+----------+
                             |
                             v
                    +-------------------+
                    |  Config Loader    |  <-- cosmiconfig + zod validation
                    |  src/config/      |
                    +--------+----------+
                             |
                             v
                    +-------------------+
                    |  Healer           |  <-- main orchestrator (retry loop)
                    |  src/core/healer  |
                    +--+---+------+-----+
                       |   |      |
          +------------+   |      +------------------+
          |                |                         |
          v                v                         v
  +-------------+  +----------------+     +-------------------+
  |  Runner     |  |  DOM Capture   |     |  LLM Provider     |
  |  (Playwright|  |  (Playwright   |     |  (OpenAI /        |
  |  subprocess)|  |   headless)    |     |   Anthropic /     |
  +------+------+  +-------+--------+     |   Ollama)         |
         |                 |              +--------+----------+
         |                 |                       |
         v                 v                       v
  +-------------+  +----------------+     +-------------------+
  |  Analyzer   |  |  DOM           |     |  Prompt Builder   |
  |  (error     |  |  Simplifier    |     |  + Response       |
  |  parsing)   |  |  (LLM context) |     |  Parser           |
  +------+------+  +-------+--------+     +--------+----------+
         |                 |                       |
         +--------+--------+                       |
                  |                                |
                  +----------- HealContext --------+
                                    |
                                    v
                          +-------------------+
                          |  Patcher (ts-morph|
                          |  AST manipulation)|
                          +--------+----------+
                                   |
                                   v
                          +-------------------+
                          |  Diff Generator   |
                          |  + Git Commit      |
                          +-------------------+
```

---

## Data Flow

### Heal Cycle

```
1. autoheal heal tests/login.spec.ts
2. Config loaded from .autohealrc.json (or env vars)
3. Playwright subprocess: npx playwright test tests/login.spec.ts
4. Exit code != 0 → stdout/stderr captured
5. Analyzer parses output → TestError[] (type, selector, location, stack)
6. Playwright headless browser captures DOM snapshot of the test's target URL
7. DOM simplifier strips noise → compact HTML representation for LLM
8. HealContext assembled:
   { testCode, error, domSnapshot, previousFixes }
9. Prompt rendered with HealContext → sent to LLM provider
10. LLM responds with JSON: { explanation, confidence, changes[] }
11. Parser validates and extracts FileChange[]
12. ts-morph performs AST-aware text substitution in the test file
13. Syntax validator checks resulting file is valid TypeScript
14. Playwright re-runs the test
15. If passing → git add + commit; if failing → retry from step 3
16. After maxRetries → restore from .autoheal.bak backup
```

---

## Error Classification System

AutoHeal classifies test failures into five categories before sending them to the LLM. Classification guides both the prompt construction and retry strategy.

| Type               | Detection Pattern                                         | Common Fix                          |
|--------------------|-----------------------------------------------------------|-------------------------------------|
| selector_not_found | "Locator ... not found", "waiting for selector"           | Update CSS/role/testid selector     |
| timeout            | "Timeout Xms exceeded", "waitFor.*Timeout"                | Increase timeout or fix selector    |
| assertion_failed   | "expect(...).toBe/toHaveText/toBeVisible"                 | Fix assertion value or selector     |
| navigation_error   | "net::ERR", "navigation failed"                           | Fix URL or add wait condition       |
| network_error      | "ECONNREFUSED", "ERR_CONNECTION_REFUSED"                  | Ensure test server is running       |

---

## LLM Provider Abstraction

All LLM providers implement the `ILLMProvider` interface:

```typescript
interface ILLMProvider {
  complete(prompt: string, options?: LLMCompletionOptions): Promise<string>;
  readonly providerName: string;
  readonly modelName: string;
}
```

This allows the core healing logic to remain provider-agnostic. Switching providers requires only a configuration change — no code changes.

### Provider Configuration

```
.autohealrc.json
  llm.provider: "openai" | "anthropic" | "ollama"
  llm.model:    any model name accepted by the provider
  llm.apiKey:   or set via OPENAI_API_KEY / ANTHROPIC_API_KEY env vars
  llm.baseUrl:  optional (useful for Ollama or OpenAI-compatible endpoints)
```

---

## AST-Based Patch Strategy

AutoHeal uses `ts-morph` (TypeScript Compiler API wrapper) rather than raw string replacement for applying fixes. This provides:

1. **Correctness**: The patch operates on the parsed AST, not regex over text. It correctly handles strings that span multiple lines, template literals, and complex selector expressions.

2. **Safety**: After applying each change, the file is re-parsed to validate it produces zero TypeScript diagnostic errors. If the patched file has syntax errors, the change is rejected and the original is restored from backup.

3. **Precision**: `oldCode` and `newCode` are exact substrings of the source file. The AST locates the exact text range, replaces it, and regenerates the file with normalized whitespace preserved.

### Fallback

If AST-based replacement fails (e.g., the LLM provided a code fragment that doesn't parse cleanly), AutoHeal falls back to direct string replacement using `String.prototype.replace`. If neither approach produces a change, the attempt is counted as failed and the retry loop continues.

---

## DOM Simplification

Raw HTML from a real application is typically 50,000–500,000 characters — far beyond a useful LLM context window. AutoHeal's simplifier reduces this to under 8,000 characters by:

1. Stripping `<script>`, `<style>`, `<svg>`, and comment nodes entirely
2. Retaining only meaningful attributes: `id`, `class`, `data-testid`, `data-cy`, `aria-label`, `role`, `type`, `name`, `placeholder`, `href`
3. Truncating text content to 100 characters per node
4. Limiting DOM traversal depth to `dom.maxDepth` (default: 8)
5. Capping total node count at `dom.maxNodes` (default: 500)

The result is a flat, indented representation that preserves the structure and selector-relevant attributes the LLM needs to identify correct alternatives.

---

## Retry and Backup Strategy

- Before the first modification, AutoHeal creates `<filename>.autoheal.bak`
- Each attempt appends to `previousFixes[]` so the LLM knows what was tried and why it failed
- On success, the backup is deleted and (if configured) a git commit is created
- On exhausting all retries, the backup is restored automatically, leaving the repo in a clean state

---

## Configuration Loading

AutoHeal uses `cosmiconfig` to discover configuration in standard locations:

```
.autohealrc
.autohealrc.json
.autohealrc.yaml
autoheal.config.js
package.json (autoheal key)
```

All configuration is validated through a `zod` schema at load time. Environment variables (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AUTOHEAL_MODEL`, `AUTOHEAL_DRY_RUN`) override their configuration file equivalents.
