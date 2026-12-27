import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";

const execFileAsync = promisify(execFile);

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout.trim();
}

export async function isGitRepo(dir: string): Promise<boolean> {
  try {
    await git(["rev-parse", "--is-inside-work-tree"], dir);
    return true;
  } catch {
    return false;
  }
}

export async function getRepoRoot(dir: string): Promise<string> {
  return git(["rev-parse", "--show-toplevel"], dir);
}

export async function hasUncommittedChanges(dir: string): Promise<boolean> {
  const output = await git(["status", "--porcelain"], dir);
  return output.length > 0;
}

/** Commits one file and leaves anything else the user has staged alone. */
export async function commitFile(
  filePath: string,
  message: string,
  repoRoot: string
): Promise<string> {
  await git(["add", "--", filePath], repoRoot);
  await git(["commit", "-m", message, "--", filePath], repoRoot);
  return git(["rev-parse", "HEAD"], repoRoot);
}

export async function getCurrentBranch(dir: string): Promise<string> {
  return git(["rev-parse", "--abbrev-ref", "HEAD"], dir);
}

export async function getLastCommitHash(dir: string): Promise<string> {
  return git(["rev-parse", "HEAD"], dir);
}

export async function resetFile(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  await git(["checkout", "--", filePath], dir);
}

export async function getDiff(filePath: string, dir: string): Promise<string> {
  try {
    return git(["diff", filePath], dir);
  } catch {
    return "";
  }
}
