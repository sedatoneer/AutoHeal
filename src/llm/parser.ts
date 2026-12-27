import type { FixSuggestion, FileChange } from "../types";
import { ParseError } from "../types/errors";

interface RawFixResponse {
  explanation?: string;
  confidence?: number;
  changes?: Array<{
    filePath?: string;
    oldCode?: string;
    newCode?: string;
    lineStart?: number;
    lineEnd?: number;
  }>;
}

export function parseFixSuggestion(
  rawResponse: string,
  defaultFilePath: string
): FixSuggestion {
  const json = extractJSON(rawResponse);

  if (!json) {
    throw new ParseError(
      "LLM response does not contain valid JSON",
      rawResponse
    );
  }

  let parsed: RawFixResponse;
  try {
    parsed = JSON.parse(json) as RawFixResponse;
  } catch (err) {
    throw new ParseError(
      `Failed to parse LLM JSON response: ${err instanceof Error ? err.message : String(err)}`,
      json
    );
  }

  if (!parsed.explanation) {
    throw new ParseError("LLM response missing 'explanation' field", json);
  }

  const changes: FileChange[] = (parsed.changes ?? [])
    .filter((c) => c.oldCode && c.newCode)
    .map((c) => ({
      filePath: c.filePath?.trim() ? c.filePath : defaultFilePath,
      oldCode: c.oldCode!,
      newCode: c.newCode!,
      lineStart: c.lineStart ?? 0,
      lineEnd: c.lineEnd ?? 0,
    }));

  return {
    explanation: parsed.explanation,
    confidence: parsed.confidence ?? 0.5,
    changes,
  };
}

function extractJSON(text: string): string | null {
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  if (fenceMatch) {
    return fenceMatch[1];
  }

  const braceStart = text.indexOf("{");
  const braceEnd = text.lastIndexOf("}");

  if (braceStart !== -1 && braceEnd > braceStart) {
    return text.slice(braceStart, braceEnd + 1);
  }

  return null;
}
