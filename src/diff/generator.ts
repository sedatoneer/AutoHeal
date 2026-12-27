import { parsePatch } from "diff";

export interface DiffSummary {
  additions: number;
  deletions: number;
  files: number;
}

export function summarizeDiff(diffText: string): DiffSummary {
  const files = parsePatch(diffText);
  const lines = files.flatMap((file) => file.hunks.flatMap((hunk) => hunk.lines));

  return {
    additions: lines.filter((line) => line.startsWith("+")).length,
    deletions: lines.filter((line) => line.startsWith("-")).length,
    files: files.length,
  };
}
