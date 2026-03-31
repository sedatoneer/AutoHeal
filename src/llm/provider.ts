import type { LLMConfig } from "../types";
import { LLMError } from "../types/errors";
import { OpenAIProvider } from "./providers/openai";
import { AnthropicProvider } from "./providers/anthropic";
import { OllamaProvider } from "./providers/ollama";

export interface LLMCompletionOptions {
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ILLMProvider {
  complete(
    userPrompt: string,
    options?: LLMCompletionOptions
  ): Promise<string>;
  readonly providerName: string;
  readonly modelName: string;
}

export function createLLMProvider(config: LLMConfig): ILLMProvider {
  switch (config.provider) {
    case "openai":
      return new OpenAIProvider(config);
    case "anthropic":
      return new AnthropicProvider(config);
    case "ollama":
      return new OllamaProvider(config);
    default: {
      const _exhaustive: never = config.provider;
      throw new LLMError(
        `Unknown LLM provider: ${String(_exhaustive)}`,
        String(_exhaustive)
      );
    }
  }
}
