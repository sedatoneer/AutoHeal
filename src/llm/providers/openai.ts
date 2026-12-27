import OpenAI from "openai";
import type { LLMConfig } from "../../types";
import { LLMError } from "../../types/errors";
import type { ILLMProvider, LLMCompletionOptions } from "../provider";

export class OpenAIProvider implements ILLMProvider {
  private readonly client: OpenAI;
  readonly providerName = "openai";
  readonly modelName: string;
  private readonly config: LLMConfig;

  constructor(config: LLMConfig) {
    if (!config.apiKey) {
      throw new LLMError(
        "OpenAI API key is required. Set OPENAI_API_KEY or configure llm.apiKey in .autohealrc.json",
        "openai"
      );
    }

    this.config = config;
    this.modelName = config.model;
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl,
    });
  }

  async complete(
    userPrompt: string,
    options?: LLMCompletionOptions
  ): Promise<string> {
    try {
      const response = await this.client.chat.completions.create({
        model: this.modelName,
        temperature: options?.temperature ?? this.config.temperature,
        max_completion_tokens: options?.maxTokens ?? this.config.maxTokens,
        messages: [
          ...(options?.systemPrompt
            ? [{ role: "system" as const, content: options.systemPrompt }]
            : []),
          { role: "user" as const, content: userPrompt },
        ],
      });

      const content = response.choices[0]?.message?.content;

      if (!content) {
        throw new LLMError("OpenAI returned an empty response", "openai");
      }

      return content;
    } catch (err) {
      if (err instanceof LLMError) throw err;

      const message =
        err instanceof Error ? err.message : "Unknown OpenAI error";
      const statusCode =
        (err as { status?: number }).status ?? undefined;

      throw new LLMError(
        `OpenAI request failed: ${message}`,
        "openai",
        statusCode
      );
    }
  }
}
