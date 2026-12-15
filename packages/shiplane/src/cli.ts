#!/usr/bin/env node
import { runCli } from "./cli/main";

try {
  process.exitCode = await runCli(process.argv.slice(2), process.cwd());
} catch (error) {
  // A failure nobody handled still says what went wrong; DEBUG=1 adds where.
  const { message, stack } = error instanceof Error ? error : new Error(String(error));
  console.error(`✗  ${process.env.DEBUG && stack ? stack : message}`);
  process.exitCode = 1;
}
