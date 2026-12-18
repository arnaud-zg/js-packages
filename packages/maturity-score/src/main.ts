// The composition root: loads the config, builds the real adapters, plays one round.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Game } from "./application/define-game";
import type { Board } from "./ports/output.port";
import type { QuestContext } from "./ports/quest.port";
import { nodeContext } from "./adapters/context/node.context";
import { saveFile } from "./adapters/save/save-file.store";
import { play } from "./application/play";
import { openRoundPullRequest } from "./application/pull-request";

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

/** The real world for a game in `cwd`, with the version control its config names. */
export const contextFor = (cwd: string, game: Game, now?: Date): QuestContext =>
  nodeContext(cwd, now, game.versionControl);

/** Plays the game of `cwd` with the real world, and writes the save file and outputs. */
export const playIn = async (cwd: string, options: { now?: Date } = {}): Promise<Board> => {
  const game = await loadGame(cwd);
  return playGame(cwd, game, contextFor(cwd, game, options.now));
};

/** Plays a loaded game in `cwd` with `context`, and writes the save file and outputs. */
export const playGame = async (cwd: string, game: Game, context: QuestContext): Promise<Board> => {
  const folder = path.join(cwd, folderOf(game));
  return play(game, {
    context,
    save: saveFile(folder),
    write: async (file, content) => {
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, file), content);
    },
  });
};

const NO_PULL_REQUESTS =
  "no pull requests: set `pullRequests` in maturity-score.config.ts, such as githubPullRequests() from @maturity-score/github";

/**
 * `maturity-score pr`: plays a round in `cwd` and opens a pull request of its folder alone. Answers
 * the pull request's URL, or `undefined` when the board did not change.
 */
export const pullRequestIn = async (
  cwd: string,
  options: { now?: Date } = {},
): Promise<string | undefined> => {
  const game = await loadGame(cwd);
  if (!game.pullRequests) throw new Error(NO_PULL_REQUESTS);
  const context = contextFor(cwd, game, options.now);
  return openRoundPullRequest({
    folder: folderOf(game),
    now: context.now,
    play: () => playGame(cwd, game, context),
    versionControl: context.versionControl,
    pullRequests: game.pullRequests({ cwd, run: context.run }),
  });
};
