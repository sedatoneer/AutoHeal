import { Project, SyntaxKind, type SourceFile } from "ts-morph";
import path from "path";
import type { FileChange, FixSuggestion } from "../types";
import { PatchError } from "../types/errors";
import { readFile, writeFile } from "../utils/fs";
import { createPatch } from "diff";

export async function applyFix(
  suggestion: FixSuggestion,
  dryRun: boolean = false
): Promise<string> {
  const allDiffs: string[] = [];

  for (const change of suggestion.changes) {
    const diff = await applyFileChange(change, dryRun);
    allDiffs.push(diff);
  }

  return allDiffs.join("\n");
}

async function applyFileChange(
  change: FileChange,
  dryRun: boolean
): Promise<string> {
  const originalContent = await readFile(change.filePath);

  const isTypeScript = /\.(ts|tsx)$/.test(change.filePath);

  let patchedContent: string;

  if (isTypeScript && change.oldCode && change.newCode) {
    try {
      patchedContent = applyASTChange(originalContent, change, change.filePath);
    } catch {
      patchedContent = applyTextChange(originalContent, change);
    }
  } else {
    patchedContent = applyTextChange(originalContent, change);
  }

  if (patchedContent === originalContent) {
    throw new PatchError(
      `Change produced no difference in file. Old code may not match.`,
      change.filePath
    );
  }

  const diff = createPatch(
    path.basename(change.filePath),
    originalContent,
    patchedContent
  );

  if (!dryRun) {
    await writeFile(change.filePath, patchedContent);
  }

  return diff;
}

function applyASTChange(
  source: string,
  change: FileChange,
  filePath: string
): string {
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile(
    path.basename(filePath),
    source
  );

  const replaced = replaceInSourceFile(sourceFile, change.oldCode, change.newCode);

  if (!replaced) {
    throw new PatchError(
      "Could not locate the target code in AST",
      filePath
    );
  }

  return sourceFile.getFullText();
}

function replaceInSourceFile(
  sourceFile: SourceFile,
  oldCode: string,
  newCode: string
): boolean {
  const text = sourceFile.getFullText();
  const index = text.indexOf(oldCode.trim());

  if (index === -1) return false;

  const start = index;
  const end = start + oldCode.trim().length;

  sourceFile.replaceText([start, end], newCode.trim());
  return true;
}

function applyTextChange(source: string, change: FileChange): string {
  const oldTrimmed = change.oldCode.trim();

  if (source.includes(oldTrimmed)) {
    return source.replace(oldTrimmed, change.newCode.trim());
  }

  if (change.lineStart > 0 && change.lineEnd > 0) {
    const lines = source.split("\n");
    const startIdx = change.lineStart - 1;
    const endIdx = change.lineEnd;

    const before = lines.slice(0, startIdx);
    const after = lines.slice(endIdx);
    const newLines = change.newCode.split("\n");

    return [...before, ...newLines, ...after].join("\n");
  }

  return source;
}

export function validateSyntax(filePath: string, content: string): boolean {
  if (!/\.(ts|tsx)$/.test(filePath)) return true;

  try {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      path.basename(filePath),
      content
    );

    const diagnostics = sourceFile.getPreEmitDiagnostics();
    return diagnostics.length === 0;
  } catch {
    return false;
  }
}

export async function extractCodeContext(
  filePath: string,
  lineStart: number,
  lineEnd: number,
  contextLines: number = 5
): Promise<string> {
  const content = await readFile(filePath);
  const lines = content.split("\n");

  const from = Math.max(0, lineStart - contextLines - 1);
  const to = Math.min(lines.length, lineEnd + contextLines);

  return lines
    .slice(from, to)
    .map((line, i) => `${from + i + 1}: ${line}`)
    .join("\n");
}

export function findSelectorUsages(
  source: string,
  selector: string
): Array<{ line: number; code: string }> {
  const lines = source.split("\n");
  const results: Array<{ line: number; code: string }> = [];

  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(escaped);

  lines.forEach((line, index) => {
    if (pattern.test(line)) {
      results.push({ line: index + 1, code: line.trim() });
    }
  });

  return results;
}
