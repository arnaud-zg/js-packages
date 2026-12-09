// The composition root: loads the config, builds the real adapters, plays one round.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import type { Game } from "./application/define-game";
import type { Board } from "./ports/output.port";
import type { QuestContext } from "./ports/quest.port";
import { saveFile } from "./adapters/save/save-file.store";
import { play } from "./application/play";

const CONFIG_FILES = [
  "maturity-score.config.ts",
  "maturity-score.config.mts",
  "maturity-score.config.js",
  "maturity-score.config.mjs",
];

/** Reads `maturity-score.config.*` in `cwd`; Node strips the types of a `.ts` one. */
export const loadGame = async (cwd: string): Promise<Game> => {
  const found = CONFIG_FILES.map((name) => path.join(cwd, name)).find(existsSync);
  if (!found) throw new Error(`No maturity-score.config.ts in ${cwd}.`);
  const module = (await import(pathToFileURL(found).href)) as { default?: Game };
  if (!module.default)
    throw new Error(`${found} has no default export: export default defineGame({ ... }).`);
  return module.default;
};

const exec = promisify(execFile);

export const realContext = (cwd: string, now = new Date()): QuestContext => ({
  now,
  cwd,
  env: process.env,
  fetch: globalThis.fetch,
  run: async (command, args) =>
    (await exec(command, [...args], { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout,
});

/** Plays the game of `cwd` with the real world, and writes the save file and outputs. */
export const playIn = async (cwd: string, options: { now?: Date } = {}): Promise<Board> => {
  const game = await loadGame(cwd);
  const folder = path.join(cwd, game.folder ?? ".maturity-score");
  return play(game, {
    context: realContext(cwd, options.now),
    save: saveFile(folder),
    write: async (file, content) => {
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, file), content);
    },
  });
};
