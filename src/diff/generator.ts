import { createTwoFilesPatch, parsePatch, type ParsedDiff } from "diff";
import path from "path";

export function generateDiff(
  originalContent: string,
  patchedContent: string,
  filePath: string
): string {
  const fileName = path.basename(filePath);
  return createTwoFilesPatch(
    `a/${fileName}`,
    `b/${fileName}`,
    originalContent,
    patchedContent,
    "original",
    "patched",
    { context: 3 }
  );
}

export function parseDiff(diffText: string): ParsedDiff[] {
  return parsePatch(diffText);
}

export function summarizeDiff(diffText: string): DiffSummary {
  const parsed = parsePatch(diffText);
  let additions = 0;
  let deletions = 0;

  for (const file of parsed) {
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.startsWith("+")) additions++;
        else if (line.startsWith("-")) deletions++;
      }
    }
  }

  return { additions, deletions, files: parsed.length };
}

export interface DiffSummary {
  additions: number;
  deletions: number;
  files: number;
}

export function formatDiffForTerminal(diffText: string): string {
  const lines = diffText.split("\n");

  return lines
    .map((line) => {
      if (line.startsWith("+++") || line.startsWith("---")) return line;
      if (line.startsWith("+")) return `+${line}`;
      if (line.startsWith("-")) return `-${line}`;
      return line;
    })
    .join("\n");
}
