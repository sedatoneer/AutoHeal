import { Project } from "ts-morph";
import path from "path";
import { createPatch } from "diff";
import type { FileChange, FixSuggestion } from "../types";
import { PatchError } from "../types/errors";

export interface PatchResult {
  code: string;
  diff: string;
}

/**
 * Applies the suggested changes to the test source in memory. Nothing is
 * written here, so a rejected patch never reaches the disk.
 */
export function patchSource(
  source: string,
  suggestion: FixSuggestion,
  testFilePath: string
): PatchResult {
  let code = source;

  for (const change of suggestion.changes) {
    if (path.resolve(change.filePath) !== path.resolve(testFilePath)) {
      throw new PatchError(
        `Refusing to edit ${change.filePath}: only the failing test file may change.`,
        change.filePath
      );
    }
    code = replaceExact(code, change);
  }

  if (code === source) {
    throw new PatchError("The suggested change does not alter the file.", testFilePath);
  }

  return { code, diff: createPatch(path.basename(testFilePath), source, code) };
}

function replaceExact(source: string, change: FileChange): string {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const normalize = (text: string): string => text.trim().replace(/\r?\n/g, eol);

  const oldCode = normalize(change.oldCode);
  const first = source.indexOf(oldCode);

  if (oldCode === "" || first === -1) {
    throw new PatchError("oldCode was not found in the test file.", change.filePath);
  }

  const start = pickOccurrence(source, oldCode, first, change);
  return (
    source.slice(0, start) +
    normalize(change.newCode) +
    source.slice(start + oldCode.length)
  );
}

/** When oldCode appears more than once, the line number has to settle it. */
function pickOccurrence(
  source: string,
  oldCode: string,
  first: number,
  change: FileChange
): number {
  const occurrences = [first];
  let next = source.indexOf(oldCode, first + oldCode.length);
  while (next !== -1) {
    occurrences.push(next);
    next = source.indexOf(oldCode, next + oldCode.length);
  }
  if (occurrences.length === 1) return first;

  const match = occurrences.find(
    (index) => source.slice(0, index).split("\n").length === change.lineStart
  );
  if (match === undefined) {
    throw new PatchError(
      `oldCode matches ${occurrences.length} places and lineStart does not pick one.`,
      change.filePath
    );
  }
  return match;
}

/**
 * Checks syntax only. A full type check would need the project's node_modules
 * and would reject every file that imports @playwright/test.
 */
export function hasValidSyntax(filePath: string, content: string): boolean {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { allowJs: true },
  });
  const sourceFile = project.createSourceFile(path.basename(filePath), content);
  return project.getProgram().getSyntacticDiagnostics(sourceFile).length === 0;
}
