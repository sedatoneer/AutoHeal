import http from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLLMProvider } from "../../src/llm/provider";

// A local server stands in for the three APIs and records what it receives.
const replies: Record<string, unknown> = {
  "/v1/messages": {
    content: [
      { type: "thinking", thinking: "hm", signature: "" },
      { type: "text", text: "from anthropic" },
    ],
  },
  "/v1/chat/completions": { choices: [{ message: { content: "from openai" } }] },
  "/api/chat": { message: { content: "from ollama" } },
};

let baseUrl: string;
let body: Record<string, unknown>;

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk: Buffer) => (raw += chunk.toString()));
  req.on("end", () => {
    body = JSON.parse(raw) as Record<string, unknown>;
    const reply = replies[req.url ?? ""];
    res.writeHead(reply ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(reply ?? {}));
  });
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  body = {};
  vi.stubEnv("ANTHROPIC_BASE_URL", baseUrl);
});

describe("providers", () => {
  it.each([
    ["anthropic", undefined],
    ["openai", "/v1"],
    ["ollama", ""],
  ] as const)("%s sends the prompt and returns the text", async (provider, suffix) => {
    const llm = createLLMProvider({
      provider,
      model: "some-model",
      apiKey: "test",
      baseUrl: suffix === undefined ? undefined : baseUrl + suffix,
      maxTokens: 1000,
    });

    expect(await llm.complete("fix this", { systemPrompt: "be careful" })).toBe(`from ${provider}`);
    expect(body.model).toBe("some-model");
    expect(JSON.stringify(body)).toContain("be careful");
    expect(JSON.stringify(body)).not.toContain("temperature");
  });
});
