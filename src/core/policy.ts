import { Project, SyntaxKind } from "ts-morph";
import path from "path";

interface TestShape {
  tests: number;
  assertions: number;
  disabled: number;
}

const DISABLING = new Set(["skip", "fixme", "fail", "only"]);

/**
 * A model can always turn a test green by deleting its assertions or skipping
 * it. Returns the reason a patch is unacceptable, or null when it is fine.
 */
export function findPolicyViolation(
  filePath: string,
  before: string,
  after: string
): string | null {
  const old = describeTests(filePath, before);
  const patched = describeTests(filePath, after);

  if (patched.tests < old.tests) {
    return `patch removes a test (${old.tests} -> ${patched.tests})`;
  }
  if (patched.assertions < old.assertions) {
    return `patch removes an assertion (${old.assertions} -> ${patched.assertions})`;
  }
  if (patched.disabled > old.disabled) {
    return "patch disables or isolates a test (skip, fixme, fail or only)";
  }
  return null;
}

function describeTests(filePath: string, source: string): TestShape {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { allowJs: true },
  });
  const sourceFile = project.createSourceFile(path.basename(filePath), source);
  const shape: TestShape = { tests: 0, assertions: 0, disabled: 0 };

  for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const callee = call.getExpression().getText();

    if (callee === "test" || callee === "it") shape.tests++;
    if (callee === "expect" || callee === "expect.soft") shape.assertions++;

    const [root, ...members] = callee.split(".");
    if ((root === "test" || root === "it") && members.some((m) => DISABLING.has(m))) {
      shape.disabled++;
    }
  }

  return shape;
}
