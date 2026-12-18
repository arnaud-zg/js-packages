import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { QuestContext } from "../../ports/quest.port";
import type { VersionControlAdapter } from "../../ports/version-control.port";
import { noVersionControl } from "../version-control/no-version-control";

const exec = promisify(execFile);

/**
 * The real world, as quests see it: this machine's clock, variables, network and commands, and the
 * repository through `versionControl` (none when left out: reading it throws, with a hint).
 */
export const nodeContext = (
  cwd: string,
  now = new Date(),
  versionControl?: VersionControlAdapter,
): QuestContext => {
  const run: QuestContext["run"] = async (command, args) =>
    (await exec(command, [...args], { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout;
  return {
    now,
    cwd,
    env: process.env,
    fetch: globalThis.fetch,
    run,
    versionControl: versionControl ? versionControl({ cwd, run }) : noVersionControl,
  };
};
