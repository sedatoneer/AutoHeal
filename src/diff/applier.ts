import { applyPatch, parsePatch } from "diff";

export function applyDiffPatch(
  originalContent: string,
  diffText: string
): string | false {
  try {
    const parsed = parsePatch(diffText);
    if (parsed.length === 0) return false;

    return applyPatch(originalContent, parsed[0]);
  } catch {
    return false;
  }
}

export function canApplyPatch(
  originalContent: string,
  diffText: string
): boolean {
  const result = applyDiffPatch(originalContent, diffText);
  return result !== false;
}
