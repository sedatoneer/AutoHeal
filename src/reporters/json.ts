import path from "path";
import type { HealResult, AnalysisResult } from "../types";
import { writeJSON, ensureDir } from "../utils/fs";

export class JSONReporter {
  private readonly outputDir: string;

  constructor(outputDir: string = ".autoheal-cache") {
    this.outputDir = outputDir;
  }

  async writeHealReport(result: HealResult): Promise<string> {
    await ensureDir(this.outputDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const baseName = path.basename(result.filePath, path.extname(result.filePath));
    const reportPath = path.join(
      this.outputDir,
      `heal-${baseName}-${timestamp}.json`
    );

    await writeJSON(reportPath, {
      type: "heal",
      timestamp: new Date().toISOString(),
      ...result,
    });

    return reportPath;
  }

  async writeAnalysisReport(analysis: AnalysisResult): Promise<string> {
    await ensureDir(this.outputDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const baseName = path.basename(
      analysis.filePath,
      path.extname(analysis.filePath)
    );
    const reportPath = path.join(
      this.outputDir,
      `analysis-${baseName}-${timestamp}.json`
    );

    await writeJSON(reportPath, {
      type: "analysis",
      timestamp: new Date().toISOString(),
      ...analysis,
    });

    return reportPath;
  }
}
