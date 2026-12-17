import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { QuestContext } from "../../ports/quest.port";

const exec = promisify(execFile);

/** The real world, as quests see it: this machine's clock, variables, network and commands. */
export const nodeContext = (cwd: string, now = new Date()): QuestContext => ({
  now,
  cwd,
  env: process.env,
  fetch: globalThis.fetch,
  run: async (command, args) =>
    (await exec(command, [...args], { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout,
});
