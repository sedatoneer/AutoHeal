# AutoHeal

[![CI](https://github.com/sedatoneer/AutoHeal/actions/workflows/ci.yml/badge.svg)](https://github.com/sedatoneer/AutoHeal/actions/workflows/ci.yml)

A command-line tool that repairs broken Playwright tests with a language model. When a button is renamed or a test id changes, AutoHeal runs the failing test, shows the model what the page looked like when it broke, applies the suggested patch and runs the test again. A fix only counts if the test passes.

Works with OpenAI, Anthropic and Ollama.

## What it will not do

A model can make any test pass by deleting its assertions. AutoHeal compares the file before and after each patch and rejects the patch if it:

- removes a test or an `expect` call
- adds `skip`, `fixme`, `fail` or `only`
- edits any file other than the failing test
- does not parse

The reason for the rejection goes into the next prompt. If no attempt works, the original file is restored.

This does not catch everything. A model can still weaken an assertion, for example by changing the expected text, so read the diff before you merge it.

## Install

AutoHeal is not on npm. The `autoheal` package there is a different project.

```bash
git clone https://github.com/sedatoneer/AutoHeal
cd AutoHeal
npm ci
npm run build
npm link
```

It needs Node.js 22.12 or later.

## Use

In your own project:

```bash
autoheal config init
export ANTHROPIC_API_KEY=...   # or OPENAI_API_KEY

autoheal heal tests/login.spec.ts --dry-run   # print the patch, write nothing
autoheal heal tests/login.spec.ts             # patch, rerun, keep it if it passes
autoheal heal --all                           # every failing test file
autoheal analyze tests/login.spec.ts --no-fix # classify the errors, no model call
```

| Option | Effect |
|---|---|
| `--dry-run` | Show the first acceptable patch without writing it |
| `--max-retries <n>` | Attempts per file, 1 to 10 (default 3) |
| `--provider`, `--model` | Override the configured model for this run |
| `--json` | Also write a report to `outputDir` |
| `-c, --config <path>` | Use another config file |
| `-v, --verbose` | Print each step |

## Configure

`.autohealrc.json`:

```json
{
  "llm": { "provider": "anthropic", "model": "claude-sonnet-5-6" },
  "playwright": { "configPath": "./playwright.config.ts", "timeout": 30000 },
  "heal": { "maxRetries": 3, "commitOnSuccess": false }
}
```

| Key | Default | Notes |
|---|---|---|
| `llm.provider` | required | `openai`, `anthropic` or `ollama` |
| `llm.model` | required | Any model name the provider accepts |
| `llm.baseUrl` | provider default | For OpenAI and Ollama |
| `llm.maxTokens` | `4096` | |
| `llm.temperature` | not sent | OpenAI and Ollama only |
| `playwright.configPath` | `./playwright.config.ts` | Ignored if the file does not exist |
| `playwright.timeout` | `30000` | Per test, in milliseconds |
| `heal.maxRetries` | `3` | |
| `heal.commitOnSuccess` | `false` | Commits the healed file only, never other staged changes |
| `heal.backupOriginal` | `true` | Keeps a `.autoheal.bak` copy while running, in case the process is killed |
| `dom.maxDepth`, `dom.maxNodes` | `8`, `500` | Limits for the page sent to the model |

API keys are read from `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`.

## What is sent to the model

The test file, the error, Playwright's snapshot of the page at the moment of failure, and a trimmed copy of the first page the test opens. Do not use a hosted model on pages with data you cannot share. Ollama keeps everything on your machine.

## Known limits

- The snapshot from the moment of failure has roles and text but no ids or test ids. Those come from loading the test's first `page.goto` address separately, so on later pages behind a login the model sees less.
- I have not measured how often each model finds a correct fix. The test suite uses prepared answers in place of a model, and checks what AutoHeal does with good and bad ones.

## Development

```bash
npx playwright install chromium
npm test
npm run lint
```

The tests in `tests/e2e` start the real Playwright CLI against a small login page. [ARCHITECTURE.md](./ARCHITECTURE.md) describes the code.

MIT license.
