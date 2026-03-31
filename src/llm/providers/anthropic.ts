import Anthropic from "@anthropic-ai/sdk";
import type { LLMConfig } from "../../types";
import { LLMError } from "../../types/errors";
import type { ILLMProvider, LLMCompletionOptions } from "../provider";

export class AnthropicProvider implements ILLMProvider {
  private readonly client: Anthropic;
  readonly providerName = "anthropic";
  readonly modelName: string;
  private readonly config: LLMConfig;

  constructor(config: LLMConfig) {
    if (!config.apiKey) {
      throw new LLMError(
        "Anthropic API key is required. Set ANTHROPIC_API_KEY or configure llm.apiKey in .autohealrc.json",
        "anthropic"
      );
    }

    this.config = config;
    this.modelName = config.model;
    this.client = new Anthropic({ apiKey: config.apiKey });
  }

  async complete(
    userPrompt: string,
    options?: LLMCompletionOptions
  ): Promise<string> {
    try {
      const response = await this.client.messages.create({
        model: this.modelName,
        max_tokens: options?.maxTokens ?? this.config.maxTokens,
        temperature: options?.temperature ?? this.config.temperature,
        system: options?.systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      });

      const block = response.content[0];
      if (!block || block.type !== "text") {
        throw new LLMError("Anthropic returned a non-text response", "anthropic");
      }

      return block.text;
    } catch (err) {
      if (err instanceof LLMError) throw err;

      const message =
        err instanceof Error ? err.message : "Unknown Anthropic error";
      const statusCode =
        (err as { status?: number }).status ?? undefined;

      throw new LLMError(
        `Anthropic request failed: ${message}`,
        "anthropic",
        statusCode
      );
    }
  }
}
