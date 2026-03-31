import chalk from "chalk";

type LogLevel = "debug" | "info" | "warn" | "error";

let currentLevel: LogLevel = "info";
let debugEnabled = false;

const levels: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

export const logger = {
  setLevel(level: LogLevel): void {
    currentLevel = level;
    debugEnabled = level === "debug";
  },

  debug(message: string, ...args: unknown[]): void {
    if (debugEnabled) {
      console.log(chalk.gray(`[debug] ${message}`), ...args);
    }
  },

  info(message: string, ...args: unknown[]): void {
    if (levels[currentLevel] <= levels.info) {
      console.log(chalk.blue("[info]"), message, ...args);
    }
  },

  warn(message: string, ...args: unknown[]): void {
    if (levels[currentLevel] <= levels.warn) {
      console.warn(chalk.yellow("[warn]"), message, ...args);
    }
  },

  error(message: string, ...args: unknown[]): void {
    if (levels[currentLevel] <= levels.error) {
      console.error(chalk.red("[error]"), message, ...args);
    }
  },

  success(message: string, ...args: unknown[]): void {
    console.log(chalk.green("[ok]"), message, ...args);
  },

  dim(message: string): void {
    console.log(chalk.dim(message));
  },
};
