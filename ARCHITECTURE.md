# Architecture

## The repair loop

`src/core/healer.ts` runs this loop for one test file:

1. Run the test. Stop if it passes, or if the failure has nothing to do with the test code (no browser installed, app not running).
2. Collect the error, Playwright's `error-context.md` snapshot and the DOM of the first page.
3. Send these to the model with the reasons earlier attempts did not work.
4. Check the answer in memory. Nothing is written until it passes every check.
5. Write the patch and run the test again.
6. Stop if it passes. Otherwise go back to step 2 with the patched file.

Patches build on each other. A test with two broken selectors stops at the first one, so the second only shows up after the first is fixed. When the attempts run out, the original file is written back.

## Modules

| Path | Job |
|---|---|
| `core/runner.ts` | Starts Playwright, reads its output, finds failing files |
| `core/analyzer.ts` | Sorts error text into types such as `selector_not_found` |
| `core/patcher.ts` | Applies a patch in memory and checks the syntax |
| `core/policy.ts` | Rejects patches that remove or disable tests |
| `dom/` | Loads the page and trims it to the attributes that matter for selectors |
| `llm/` | Prompt, answer parsing and the three providers |
| `config/` | Loads `.autohealrc.json` and validates it with zod |

## Decisions

**Text replacement for the patch, a syntax tree for the checks.** The model returns `oldCode` and `newCode`. `oldCode` must match the file exactly, and if it matches more than one place the line number has to decide. Fuzzy matching would sometimes edit the wrong line. `ts-morph` then parses the result to check the syntax and to count tests and assertions, so a commented-out `expect` does not count.

**Syntax check only.** An earlier version ran a full type check on the patched file in an isolated project. `@playwright/test` could not be resolved there, so every valid fix was thrown away. The Playwright run that follows is a better test of the code anyway.

**No shell.** Playwright is started with `node` and an argument list. Paths with spaces work on Windows, and a file name cannot inject a command. Playwright reads file arguments as regular expressions, so `toFileFilter` escapes them.

**The project's own Playwright.** The CLI is resolved from the project being repaired, because browser builds are tied to the Playwright version.
