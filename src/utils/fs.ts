import fs from "fs/promises";
import path from "path";

export async function readFile(filePath: string): Promise<string> {
  return fs.readFile(filePath, "utf-8");
}

export async function writeFile(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf-8");
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function backupFile(filePath: string): Promise<string> {
  const backupPath = `${filePath}.autoheal.bak`;
  const content = await fs.readFile(filePath, "utf-8");
  await fs.writeFile(backupPath, content, "utf-8");
  return backupPath;
}

export async function restoreBackup(filePath: string): Promise<void> {
  const backupPath = `${filePath}.autoheal.bak`;
  const content = await fs.readFile(backupPath, "utf-8");
  await fs.writeFile(filePath, content, "utf-8");
  await fs.unlink(backupPath);
}

export async function removeBackup(filePath: string): Promise<void> {
  const backupPath = `${filePath}.autoheal.bak`;
  try {
    await fs.unlink(backupPath);
  } catch {
    // backup may not exist
  }
}

export async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function findTestFiles(
  dir: string,
  pattern: RegExp = /\.(spec|test)\.(ts|js)$/
): Promise<string[]> {
  const results: string[] = [];

  async function walk(current: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);

      if (
        entry.isDirectory() &&
        !entry.name.startsWith(".") &&
        entry.name !== "node_modules" &&
        entry.name !== "dist"
      ) {
        await walk(fullPath);
      } else if (entry.isFile() && pattern.test(entry.name)) {
        results.push(fullPath);
      }
    }
  }

  await walk(dir);
  return results;
}

export async function writeJSON(filePath: string, data: unknown): Promise<void> {
  await writeFile(filePath, JSON.stringify(data, null, 2));
}

export async function readJSON<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath);
  return JSON.parse(raw) as T;
}
