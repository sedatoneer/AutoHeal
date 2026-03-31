#!/usr/bin/env node

import { Command } from "commander";
import { registerHealCommand } from "./commands/heal";
import { registerAnalyzeCommand } from "./commands/analyze";
import { registerConfigCommand } from "./commands/config";

const pkg = {
  name: "autoheal",
  version: "0.1.0",
  description: "AI-powered Playwright test healer",
};

const program = new Command();

program
  .name(pkg.name)
  .version(pkg.version, "-V, --version", "Output the current version")
  .description(pkg.description)
  .helpOption("-h, --help", "Display help for command")
  .addHelpText(
    "after",
    `
Examples:
  autoheal heal tests/login.spec.ts          Fix a specific failing test
  autoheal heal --all                         Fix all failing tests
  autoheal analyze tests/checkout.spec.ts    Analyze without applying fixes
  autoheal config init                        Create a config file
  autoheal config set llm.model gpt-4o       Update a config value

Documentation: https://github.com/sedatoneer/AutoHeal`
  );

registerHealCommand(program);
registerAnalyzeCommand(program);
registerConfigCommand(program);

program.parse(process.argv);
