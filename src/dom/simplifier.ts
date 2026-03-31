const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "svg",
  "path",
  "defs",
  "clippath",
  "lineargradient",
  "meta",
  "link",
  "head",
]);

const MEANINGFUL_ATTRS = [
  "id",
  "class",
  "name",
  "type",
  "placeholder",
  "aria-label",
  "role",
  "href",
  "src",
  "alt",
  "data-testid",
  "data-cy",
  "data-test",
  "value",
  "for",
  "action",
  "method",
];

interface ParsedNode {
  tag: string;
  attrs: Record<string, string>;
  text?: string;
  children: ParsedNode[];
}

export function simplifyDOM(
  html: string,
  maxDepth: number = 8,
  maxNodes: number = 500
): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ");

  const lines = flattenToLines(cleaned, maxDepth, maxNodes);
  return lines.join("\n");
}

function flattenToLines(
  html: string,
  maxDepth: number,
  maxNodes: number
): string[] {
  const lines: string[] = [];
  let nodeCount = 0;

  const tagPattern = /<(\/?)([\w-]+)([^>]*)>/g;
  const depthStack: string[] = [];
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null && nodeCount < maxNodes) {
    const [fullMatch, closing, tagName, attrsRaw] = match;
    const tag = tagName.toLowerCase();

    if (SKIP_TAGS.has(tag)) continue;

    const textBefore = html.slice(lastIndex, match.index).trim();
    if (textBefore && depthStack.length > 0 && depthStack.length <= maxDepth) {
      const textSnippet = textBefore.slice(0, 80);
      lines.push(`${"  ".repeat(depthStack.length)}${textSnippet}`);
    }
    lastIndex = match.index + fullMatch.length;

    if (closing === "/") {
      const last = depthStack.lastIndexOf(tag);
      if (last !== -1) {
        depthStack.splice(last, 1);
      }
      continue;
    }

    const isSelfClosing =
      attrsRaw.endsWith("/") ||
      ["input", "br", "hr", "img", "link", "meta"].includes(tag);

    const depth = depthStack.length;
    if (depth > maxDepth) continue;

    const attrs = parseAttrs(attrsRaw);
    const meaningfulAttrs = Object.entries(attrs)
      .filter(([k]) => MEANINGFUL_ATTRS.includes(k))
      .map(([k, v]) => `${k}="${v.slice(0, 60)}"`)
      .join(" ");

    const attrStr = meaningfulAttrs ? ` ${meaningfulAttrs}` : "";
    lines.push(`${"  ".repeat(depth)}<${tag}${attrStr}>`);
    nodeCount++;

    if (!isSelfClosing) {
      depthStack.push(tag);
    }
  }

  return lines;
}

function parseAttrs(attrsRaw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrPattern = /([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;

  let match: RegExpExecArray | null;
  while ((match = attrPattern.exec(attrsRaw)) !== null) {
    const [, name, dq, sq, unquoted] = match;
    if (name) {
      attrs[name] = dq ?? sq ?? unquoted ?? "true";
    }
  }

  return attrs;
}

export function truncateForLLM(text: string, maxChars: number = 8000): string {
  if (text.length <= maxChars) return text;

  const half = Math.floor(maxChars / 2);
  return (
    text.slice(0, half) +
    "\n\n[... content truncated for brevity ...]\n\n" +
    text.slice(text.length - half)
  );
}
