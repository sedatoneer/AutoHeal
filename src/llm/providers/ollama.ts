import type { LLMConfig } from "../../types";
import { LLMError } from "../../types/errors";
import type { ILLMProvider, LLMCompletionOptions } from "../provider";

interface OllamaResponse {
  message?: {
    content?: string;
  };
  response?: string;
  error?: string;
}

export class OllamaProvider implements ILLMProvider {
  private readonly baseUrl: string;
  readonly providerName = "ollama";
  readonly modelName: string;
  private readonly config: LLMConfig;

  constructor(config: LLMConfig) {
    this.config = config;
    this.modelName = config.model;
    this.baseUrl = config.baseUrl ?? "http://localhost:11434";
  }

  async complete(
    userPrompt: string,
    options?: LLMCompletionOptions
  ): Promise<string> {
    const messages: Array<{ role: string; content: string }> = [];

    if (options?.systemPrompt) {
      messages.push({ role: "system", content: options.systemPrompt });
    }

    messages.push({ role: "user", content: userPrompt });

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.modelName,
          messages,
          stream: false,
          options: {
            temperature: options?.temperature ?? this.config.temperature,
            num_predict: options?.maxTokens ?? this.config.maxTokens,
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new LLMError(
          `Ollama request failed (${response.status}): ${text}`,
          "ollama",
          response.status
        );
      }

      const data = (await response.json()) as OllamaResponse;

      if (data.error) {
        throw new LLMError(`Ollama error: ${data.error}`, "ollama");
      }

      const content =
        data.message?.content ?? data.response;

      if (!content) {
        throw new LLMError("Ollama returned an empty response", "ollama");
      }

      return content;
    } catch (err) {
      if (err instanceof LLMError) throw err;

      const message =
        err instanceof Error ? err.message : "Unknown Ollama error";

      if (message.includes("ECONNREFUSED") || message.includes("fetch failed")) {
        throw new LLMError(
          `Cannot connect to Ollama at ${this.baseUrl}. Is Ollama running?`,
          "ollama"
        );
      }

      throw new LLMError(`Ollama request failed: ${message}`, "ollama");
    }
  }
}
