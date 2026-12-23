// The composition root: loads the config, builds the real adapters, plays one round.
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Game, Level, StartLevel } from "./application/define-game";
import type { News } from "./domain/game";
import type { Board } from "./ports/output.port";
import type { QuestContext } from "./ports/quest.port";
import { nodeContext } from "./adapters/context/node.context";
import { writeIfChanged } from "./adapters/files/write-if-changed";
import { listed } from "./adapters/quests/listed.quest";
import { saysWhereItRuns } from "./adapters/quests/says-where-it-runs.quest";
import { version } from "./adapters/quests/version.quest";
import { worksFromReadme } from "./adapters/quests/works-from-readme.quest";
import { saveFile } from "./adapters/save/save-file.store";
import { levelsFrom as levelsFromQuests } from "./application/levels-from";
import { offerSchedule } from "./application/offer-schedule";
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

/**
 * The levels of a game written as data, such as a JSON file. Hand it the quest packages the data
 * names: `levelsFrom(data, { ...github, ...npm })`. maturity-score's own quests are always there.
 */
export const levelsFrom = (
  data: unknown,
  quests: Readonly<Record<string, unknown>> = {},
): [StartLevel, ...Level[]] =>
  levelsFromQuests(data, { version, listed, worksFromReadme, saysWhereItRuns, ...quests });

/** The real world for a game in `cwd`, with the version control its config names. */
export const contextFor = (cwd: string, game: Game, now?: Date): QuestContext =>
  nodeContext(cwd, now, game.versionControl);

/** Plays the game of `cwd` with the real world, and writes the save file and outputs. */
export const playIn = async (cwd: string, options: { now?: Date } = {}): Promise<Board> => {
  const game = await loadGame(cwd);
  return playGame(cwd, game, contextFor(cwd, game, options.now));
};

/** Plays a loaded game in `cwd` with `context`, and writes the save file and outputs. */
export const playGame = async (
  cwd: string,
  game: Game,
  context: QuestContext,
  news?: News,
): Promise<Board> => {
  const folder = path.join(cwd, folderOf(game));
  return play(game, {
    ...(news && { news }),
    context,
    save: saveFile(folder),
    write: (file, content) => writeIfChanged(path.join(folder, file), content),
  });
};

const NO_PULL_REQUESTS =
  "no pull requests: set `pullRequests` in maturity-score.config.ts, such as githubPullRequests() from @maturity-score/github";

/**
 * `maturity-score pr`: plays a round in `cwd` and opens a pull request of its folder alone. Answers
 * the pull request's URL, or `undefined` when no quest was met or lost.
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
    // Someone reviews it: a download count that moved is not worth their time.
    play: () => playGame(cwd, game, context, "quests"),
    versionControl: context.versionControl,
    pullRequests: game.pullRequests({ cwd, run: context.run }),
  });
};

/**
 * Asks how often to refresh the badges of `cwd`, when its pull requests can be opened on a schedule.
 * Answers what was done, `undefined` when nothing was.
 */
export const offerScheduleIn = async (
  cwd: string,
  ask: (question: string) => Promise<string>,
): Promise<string | undefined> => {
  const game = await loadGame(cwd);
  const { run, versionControl } = contextFor(cwd, game);
  const remoteUrl = await versionControl.remoteUrl().catch(() => undefined);
  const schedule = await game.pullRequests?.({ cwd, run }).schedule?.(remoteUrl);
  return schedule && offerSchedule({ schedule, ask });
};
