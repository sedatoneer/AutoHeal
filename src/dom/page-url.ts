import fs from "fs/promises";
import path from "path";

/** Finds the first page the test opens, resolving relative paths with baseURL. */
export async function findPageUrl(
  testCode: string,
  configPath?: string
): Promise<string | undefined> {
  const target = testCode.match(/\.goto\(\s*(['"`])([^'"`$]+)\1/)?.[2];
  if (!target) return undefined;
  if (/^(https?|file):/.test(target)) return target;
  if (!configPath) return undefined;

  const config = await fs.readFile(path.resolve(configPath), "utf-8").catch(() => "");
  const baseURL = config.match(/baseURL:\s*(['"`])([^'"`$]+)\1/)?.[2];
  if (!baseURL || !URL.canParse(target, baseURL)) return undefined;

  return new URL(target, baseURL).href;
}
