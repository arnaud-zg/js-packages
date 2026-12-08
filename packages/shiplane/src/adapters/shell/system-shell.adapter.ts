import { execFile, spawn } from "node:child_process";
import path from "node:path";
import type { ChildProcess, StdioOptions } from "node:child_process";

import type { RunOptions, Shell } from "../../ports/shell.port";
import { liveLine } from "../terminal/live-line";

// eas prints megabytes of fingerprint JSON: the default 1 MB buffer is far too small.
const MAX_BUFFER = 256 * 1024 * 1024;

// The tools this CLI drives read their own variables (GH_TOKEN, EXPO_TOKEN, FLY_API_TOKEN).

const environment = (options: RunOptions) => ({ ...process.env, ...options.env });

// A shielded command leads its own process group, out of reach of the terminal's Ctrl-C; Windows
// has no process groups, so there it is not shielded.
const CAN_SHIELD = process.platform !== "win32";
const shielded = new Set<ChildProcess>();

const interruptShielded = (signal: NodeJS.Signals) => {
  for (const child of shielded) {
    if (child.pid === undefined) continue;
    try {
      process.kill(-child.pid, signal);
    } catch {
      // It ended on its own meanwhile.
    }
  }
};

// Whatever ends shiplane, no shielded command outlives it.
process.once("exit", () => interruptShielded("SIGTERM"));

const stdioOf = (options: RunOptions, shield: boolean): StdioOptions => {
  const stdout = options.quiet ? "pipe" : "inherit";
  const stderr = options.errors || options.quiet ? "pipe" : "inherit";
  if (options.input !== undefined) return ["pipe", stdout, stderr];
  // A process group the terminal does not foreground is stopped when it reads the keyboard.
  return [shield ? "ignore" : "inherit", stdout, stderr];
};

export const systemShell: Shell = {
  capture: (command, args, options = {}) =>
    new Promise((resolve) => {
      const child = execFile(
        command,
        [...args],
        { cwd: options.cwd, env: environment(options), maxBuffer: MAX_BUFFER },
        (error, stdout, stderr) => {
          // A command that is not installed answers 127, as a shell would.
          const code = error?.code;
          const status = !error ? 0 : typeof code === "number" ? code : code === "ENOENT" ? 127 : 1;
          resolve({ status, stdout, stderr });
        },
      );
      if (options.input !== undefined) child.stdin?.end(options.input);
    }),
  // A child writing to the terminal owns it: the live line steps aside meanwhile. A quiet one
  // writes nothing there, so the live line keeps going.
  attach: (command, args, options = {}) => {
    const run = () =>
      new Promise<number>((resolve) => {
        const shield = options.shielded === true && CAN_SHIELD;
        const child: ChildProcess = spawn(command, [...args], {
          cwd: options.cwd,
          env: environment(options),
          stdio: stdioOf(options, shield),
          detached: shield,
        });
        if (shield) shielded.add(child);
        if (options.input !== undefined) child.stdin?.end(options.input);
        // Shown as it comes, unless quiet, and read for what it says.
        child.stdout?.on("data", (chunk: Buffer) => options.errors?.(chunk.toString()));
        child.stderr?.on("data", (chunk: Buffer) => {
          if (!options.quiet) process.stderr.write(chunk);
          options.errors?.(chunk.toString());
        });
        child.on("error", () => {
          shielded.delete(child);
          resolve(127);
        });
        child.on("close", (code) => {
          shielded.delete(child);
          resolve(code ?? 1);
        });
      });
    return options.quiet ? run() : liveLine.hold(run);
  },

  interrupt: () => interruptShielded("SIGINT"),
  env: (name) => process.env[name],
  prependPath: (dir) => {
    process.env.PATH = [dir, process.env.PATH].filter(Boolean).join(path.delimiter);
  },
};
