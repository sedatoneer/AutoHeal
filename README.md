# AutoHeal

AutoHeal watches your Playwright tests break, figures out why, and fixes them — automatically. It captures the live DOM, analyzes the failure, sends the context to an LLM, applies the fix as an AST patch, and re-runs the test to verify.

---

## How It Works

1. Run a failing Playwright test and capture the error, stack trace, and live DOM snapshot
2. Assemble the full context — test code, error type, failed selector, DOM state, previous attempts
3. Send to your LLM of choice (OpenAI, Anthropic, or Ollama)
4. Apply the suggested fix using `ts-morph` AST manipulation
5. Re-run the test; if it passes, commit the change. If not, retry up to `maxRetries` times.

---

## Installation

```bash
npm install -g autoheal
```

Or use it locally inside a project:

```bash
npm install --save-dev autoheal
```

Requires Node.js 18 or later.

---

## Quick Start

**1. Initialize configuration**

```bash
autoheal config init
```

**2. Set your API key**

```bash
export OPENAI_API_KEY=sk-...
# or
export ANTHROPIC_API_KEY=sk-ant-...
```

**3. Run AutoHeal on a failing test**

```bash
autoheal heal tests/login.spec.ts
```

**4. Fix all failing tests at once**

```bash
autoheal heal --all
```

---

## CLI Reference

| Command | Description |
|---|---|
| `autoheal heal <file>` | Heal a specific test file |
| `autoheal heal --all` | Heal all currently failing tests |
| `autoheal heal --dry-run` | Preview fixes without writing to disk |
| `autoheal heal --max-retries <n>` | Override retry limit (default: 3) |
| `autoheal heal --provider <name>` | Use a specific LLM provider for this run |
| `autoheal heal --model <name>` | Use a specific model for this run |
| `autoheal heal --json` | Write results to a JSON report file |
| `autoheal heal -v` | Enable verbose debug output |
| `autoheal analyze <file>` | Analyze errors without applying any fix |
| `autoheal analyze --no-fix` | Analyze errors without calling LLM |
| `autoheal config init` | Create `.autohealrc.json` in the current directory |
| `autoheal config set <key> <val>` | Update a config value using dot notation |
| `autoheal config show` | Print the resolved configuration |

---

## Configuration

AutoHeal reads configuration from `.autohealrc.json` in your project root, or any [cosmiconfig](https://github.com/cosmiconfig/cosmiconfig)-compatible location.

```json
{
  "llm": {
    "provider": "openai",
    "model": "gpt-4o",
    "maxTokens": 4096,
    "temperature": 0.2
  },
  "playwright": {
    "configPath": "./playwright.config.ts",
    "timeout": 30000
  },
  "heal": {
    "maxRetries": 3,
    "commitOnSuccess": true,
    "backupOriginal": true,
    "dryRun": false
  },
  "dom": {
    "maxDepth": 8,
    "maxNodes": 500
  },
  "reporters": ["terminal"],
  "outputDir": ".autoheal-cache"
}
```

### Full Configuration Reference

| Key | Type | Default | Description |
|---|---|---|---|
| `llm.provider` | `openai` \| `anthropic` \| `ollama` | — | LLM backend |
| `llm.model` | string | — | Model name (e.g. `gpt-4o`, `claude-opus-4-5`) |
| `llm.apiKey` | string | env var | API key (prefer env vars) |
| `llm.baseUrl` | string | provider default | Override endpoint URL |
| `llm.maxTokens` | number | `4096` | Max tokens in LLM response |
| `llm.temperature` | number | `0.2` | Sampling temperature |
| `playwright.configPath` | string | `./playwright.config.ts` | Playwright config location |
| `playwright.timeout` | number | `30000` | Test timeout in ms |
| `heal.maxRetries` | number | `3` | Max LLM attempts before giving up |
| `heal.commitOnSuccess` | boolean | `true` | Commit the fix automatically |
| `heal.backupOriginal` | boolean | `true` | Keep `.autoheal.bak` during healing |
| `heal.dryRun` | boolean | `false` | Analyze and plan without writing |
| `dom.maxDepth` | number | `8` | Max DOM traversal depth |
| `dom.maxNodes` | number | `500` | Max DOM nodes to include |
| `dom.includeStyles` | boolean | `false` | Include style attributes |
| `reporters` | array | `["terminal"]` | Active reporters |
| `outputDir` | string | `.autoheal-cache` | JSON report output directory |

---

## LLM Provider Setup

### OpenAI

```bash
export OPENAI_API_KEY=sk-...
```

```json
{ "llm": { "provider": "openai", "model": "gpt-4o" } }
```

Recommended models: `gpt-4o`, `gpt-4-turbo`

### Anthropic

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

```json
{ "llm": { "provider": "anthropic", "model": "claude-opus-4-5" } }
```

Recommended models: `claude-opus-4-5`, `claude-sonnet-4-5`

### Ollama (local, no API key needed)

```bash
ollama pull llama3.1
```

```json
{
  "llm": {
    "provider": "ollama",
    "model": "llama3.1",
    "baseUrl": "http://localhost:11434"
  }
}
```

Any model available via `ollama list` works. Larger models produce better fixes.

---

## Environment Variables

| Variable | Description |
|---|---|
| `OPENAI_API_KEY` | OpenAI API key |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `AUTOHEAL_MODEL` | Override model name at runtime |
| `AUTOHEAL_DRY_RUN` | Set to `true` to enable dry-run mode |

---

## How Fixes Are Applied

AutoHeal does not use find-and-replace regex. It uses `ts-morph`, a TypeScript Compiler API wrapper, to:

1. Parse the test file into an AST
2. Locate the exact source range of `oldCode`
3. Replace it with `newCode`
4. Validate the result compiles without diagnostic errors
5. Write the patched file to disk

If the AST approach fails, it falls back to direct string replacement. If neither produces a valid change, the attempt is discarded and the retry loop continues with the accumulated failure context.

Original files are always backed up as `<filename>.autoheal.bak` before any modification.

---

## Contributing

Contributions are welcome. Please open an issue before starting significant work.

**Setup:**

```bash
git clone https://github.com/sedatoneer/AutoHeal
cd AutoHeal
npm install
npm run build
```

**Run lint:**

```bash
npm run lint
```

**Project structure:** See [ARCHITECTURE.md](./ARCHITECTURE.md) for a full explanation of how the components fit together.

---

## License

MIT. See [LICENSE](./LICENSE) for details.
