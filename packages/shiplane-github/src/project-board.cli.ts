#!/usr/bin/env node
import { spawn } from "node:child_process";
import type { Shell, ShellResult } from "shiplane/plugin";

import { gitHubProject, PROJECT_TOKEN_VARIABLE } from "./github-project.adapter";
import { boardCommandOptions, runBoardCommand } from "./project-board.command";
import { BOARD_OPTIONS_VARIABLE } from "./project-board.feature";

const run = (command: string, args: readonly string[], input?: string, shown = false) =>
  new Promise<ShellResult>((resolve) => {
    const child = spawn(command, args, {
      stdio: [input ? "pipe" : "ignore", shown ? "inherit" : "pipe", shown ? "inherit" : "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", () => resolve({ status: 127, stdout, stderr }));
    child.on("close", (status) => resolve({ status: status ?? 1, stdout, stderr }));
    if (input) child.stdin?.end(input);
  });

const shell: Shell = {
  capture: (command, args, options) => run(command, args, options?.input),
  attach: async (command, args, options) => (await run(command, args, options?.input, true)).status,
  env: (name) => process.env[name],
};

const { board, statuses } = boardCommandOptions(process.env[BOARD_OPTIONS_VARIABLE]);
process.exitCode = await runBoardCommand({
  verb: process.argv[2] ?? "",
  board,
  statuses,
  project: gitHubProject({ board, token: process.env[PROJECT_TOKEN_VARIABLE] }).create({
    root: process.cwd(),
    shell,
  }),
  print: (line) => console.info(line),
});
