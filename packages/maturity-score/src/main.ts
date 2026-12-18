// The composition root: loads the config, builds the real adapters, plays one round.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Game } from "./application/define-game";
import type { CommitMessage } from "./ports/commit-message.port";
import type { Board } from "./ports/output.port";
import { nodeContext } from "./adapters/context/node.context";
import { conventionalCommit } from "./adapters/messages/conventional-commit.message";
import { saveFile } from "./adapters/save/save-file.store";
import { play } from "./application/play";

const CONFIG_FILES = [
  "maturity-score.config.ts",
  "maturity-score.config.mts",
  "maturity-score.config.js",
  "maturity-score.config.mjs",
];

export const findConfig = (cwd: string) =>
  CONFIG_FILES.map((name) => path.join(cwd, name)).find(existsSync);

export const folderOf = (game: Game) => game.folder ?? ".maturity-score";

/** Reads `maturity-score.config.*` in `cwd`; Node strips the types of a `.ts` one. */
export const loadGame = async (cwd: string): Promise<Game> => {
  const found = findConfig(cwd);
  if (!found)
    throw new Error(
      `No maturity-score.config.ts in ${cwd}. Run maturity-score setup to write one.`,
    );
  const module = (await import(pathToFileURL(found).href)) as { default?: Game };
  if (!module.default)
    throw new Error(`${found} has no default export: export default defineGame({ ... }).`);
  return module.default;
};

/** The game's commit message, or `conventionalCommit()` when its config names none. */
export const commitMessageOf = (game: Game): CommitMessage =>
  game.commitMessage ?? conventionalCommit();

/** Plays the game of `cwd` with the real world, and writes the save file and outputs. */
export const playIn = async (cwd: string, options: { now?: Date } = {}): Promise<Board> =>
  playGame(cwd, await loadGame(cwd), options);

/** Plays an already loaded game in `cwd`, like `playIn`. */
export const playGame = async (
  cwd: string,
  game: Game,
  options: { now?: Date } = {},
): Promise<Board> => {
  const folder = path.join(cwd, folderOf(game));
  return play(game, {
    context: nodeContext(cwd, options.now),
    save: saveFile(folder),
    write: async (file, content) => {
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, file), content);
    },
  });
};
