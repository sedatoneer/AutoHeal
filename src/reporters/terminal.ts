import chalk from "chalk";
import ora, { type Ora } from "ora";
import type { HealResult, AnalysisResult, TestError } from "../types";
import { summarizeDiff } from "../diff/generator";

export class TerminalReporter {
  private spinner: Ora | null = null;

  startSpinner(text: string): void {
    this.spinner = ora({
      text,
      color: "cyan",
    }).start();
  }

  updateSpinner(text: string): void {
    if (this.spinner) {
      this.spinner.text = text;
    }
  }

  succeedSpinner(text: string): void {
    this.spinner?.succeed(chalk.green(text));
    this.spinner = null;
  }

  failSpinner(text: string): void {
    this.spinner?.fail(chalk.red(text));
    this.spinner = null;
  }

  warnSpinner(text: string): void {
    this.spinner?.warn(chalk.yellow(text));
    this.spinner = null;
  }

  reportHealStart(filePath: string): void {
    console.log(
      "\n" + chalk.bold.white("AutoHeal") + " " + chalk.dim("v0.1.0")
    );
    console.log(chalk.dim("─".repeat(60)));
    console.log(
      chalk.cyan("Target:") + " " + chalk.white(filePath)
    );
    console.log(chalk.dim("─".repeat(60)) + "\n");
  }

  reportAttempt(attempt: number, maxRetries: number): void {
    console.log(
      chalk.bold(`\nAttempt ${attempt}/${maxRetries}`)
    );
  }

  reportError(error: TestError): void {
    console.log(chalk.red("  Error type: ") + chalk.white(error.type));
    console.log(
      chalk.red("  Message:    ") +
      chalk.white(error.message.slice(0, 120))
    );
    if (error.selector) {
      console.log(chalk.red("  Selector:   ") + chalk.yellow(error.selector));
    }
    console.log(
      chalk.dim(`  Location:   ${error.location.file}:${error.location.line}`)
    );
  }

  reportFixApplied(explanation: string, confidence: number): void {
    const confidenceColor =
      confidence >= 0.8
        ? chalk.green
        : confidence >= 0.5
        ? chalk.yellow
        : chalk.red;

    console.log(chalk.cyan("\n  Fix:") + " " + chalk.white(explanation.slice(0, 120)));
    console.log(
      chalk.cyan("  Confidence:") +
      " " +
      confidenceColor(`${Math.round(confidence * 100)}%`)
    );
  }

  reportDiff(diffText: string): void {
    const summary = summarizeDiff(diffText);
    console.log(
      chalk.dim(
        `\n  Changes: +${summary.additions} -${summary.deletions} across ${summary.files} file(s)`
      )
    );

    const lines = diffText.split("\n").slice(0, 40);
    for (const line of lines) {
      if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("@@")) {
        console.log(chalk.dim(line));
      } else if (line.startsWith("+")) {
        console.log(chalk.green(line));
      } else if (line.startsWith("-")) {
        console.log(chalk.red(line));
      }
    }
  }

  reportHealResult(result: HealResult): void {
    console.log("\n" + chalk.dim("─".repeat(60)));

    if (result.success) {
      console.log(
        chalk.bold.green("Test healed successfully") +
        chalk.dim(` in ${result.attempts} attempt${result.attempts !== 1 ? "s" : ""}`)
      );

      if (result.committed) {
        console.log(
          chalk.dim("Committed: ") + chalk.white(result.commitHash?.slice(0, 8) ?? "")
        );
      }
    } else if (result.appliedDiff) {
      console.log(chalk.bold.yellow("Dry run: proposed patch, nothing was written"));
    } else {
      console.log(
        chalk.bold.red("Healing failed") +
        chalk.dim(` after ${result.attempts} attempt${result.attempts !== 1 ? "s" : ""}`)
      );
      console.log(
        chalk.dim("The original file has been restored.")
      );
    }

    if (result.appliedDiff) this.reportDiff(result.appliedDiff);

    const seconds = (result.totalDuration / 1000).toFixed(1);
    console.log(chalk.dim(`Duration: ${seconds}s`));
    console.log(chalk.dim("─".repeat(60)) + "\n");
  }

  reportAnalysis(analysis: AnalysisResult): void {
    console.log(
      "\n" + chalk.bold.white("AutoHeal Analysis") + " " + chalk.dim("v0.1.0")
    );
    console.log(chalk.dim("─".repeat(60)));
    console.log(chalk.cyan("File: ") + chalk.white(analysis.filePath));

    if (analysis.errors.length === 0) {
      console.log(chalk.green("\nNo errors detected — test appears healthy."));
    } else {
      console.log(
        chalk.yellow(`\nFound ${analysis.errors.length} error(s):\n`)
      );

      analysis.errors.forEach((err, i) => {
        console.log(chalk.bold(`  ${i + 1}. ${err.type}`));
        console.log(chalk.dim(`     ${err.message.slice(0, 100)}`));
        if (err.selector) {
          console.log(chalk.dim(`     Selector: ${err.selector}`));
        }
      });

      if (analysis.errorPatterns.length > 0) {
        console.log(chalk.cyan("\nError patterns:\n"));
        analysis.errorPatterns.forEach((p) => {
          console.log(
            chalk.white(`  - ${p.type}`) +
            chalk.dim(` (x${p.frequency}) — ${p.description}`)
          );
        });
      }
    }

    console.log(chalk.dim("─".repeat(60)) + "\n");
  }

  info(message: string): void {
    console.log(chalk.dim(`  > ${message}`));
  }

  warn(message: string): void {
    console.log(chalk.yellow(`  ! ${message}`));
  }

  error(message: string): void {
    console.log(chalk.red(`  x ${message}`));
  }
}
