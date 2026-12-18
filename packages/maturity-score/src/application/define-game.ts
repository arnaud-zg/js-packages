import type { LevelRule } from "../domain/game";
import type { Output } from "../ports/output.port";
import type { PullRequestsAdapter } from "../ports/pull-request.port";
import type { Quest } from "../ports/quest.port";
import type { SubjectSource } from "../ports/subject-source.port";
import type { VersionControlAdapter } from "../ports/version-control.port";

export interface StartLevel {
  name: string;
  /** An emoji: 🥚. */
  icon: string;
  /** What to do on reaching it: "release 1.0.0". */
  hint?: string;
}

export interface Level extends StartLevel {
  /** Each quest by the name a person reads: `{ "Calm API": changelog() }`. */
  quests: Record<string, Quest>;
}

export interface Game {
  subjects: SubjectSource;
  /** Where every subject starts, then each level above it, in order. */
  levels: [StartLevel, ...Level[]];
  outputs?: Output[];
  /** The repository's tags, remote and commit message: `git()` from `@maturity-score/git`. */
  versionControl?: VersionControlAdapter;
  /** Where `maturity-score pr` opens its pull request: `githubPullRequests()` from `@maturity-score/github`. */
  pullRequests?: PullRequestsAdapter;
  /** The folder the save file and outputs go to, from the repository root. Default `.maturity`. */
  folder?: string;
}

/** Why a list of levels cannot be played, thrown: one level, a level with no quest, a quest twice. */
export const checkLevels = (
  levels: readonly { name: string; quests?: Readonly<Record<string, unknown>> }[],
): void => {
  if (levels.length < 2)
    throw new Error("A game needs a starting level and at least one above it.");
  const seen = new Set<string>();
  for (const { name, quests = {} } of levels.slice(1)) {
    if (Object.keys(quests).length === 0) throw new Error(`Level "${name}" has no quest.`);
    for (const quest of Object.keys(quests)) {
      if (seen.has(quest))
        throw new Error(`Quest "${quest}" is in two levels: give each its own name.`);
      seen.add(quest);
    }
  }
};

/** Checks a game once, when it is loaded, so a mistake shows before any quest runs. */
export const defineGame = (game: Game): Game => {
  checkLevels(game.levels);
  return game;
};

export const levelRules = (game: Game): LevelRule[] =>
  game.levels.map((level) => ({
    name: level.name,
    icon: level.icon,
    ...(level.hint === undefined ? {} : { hint: level.hint }),
    quests: "quests" in level ? Object.keys(level.quests) : [],
  }));

export const questsOf = (game: Game): [string, Quest][] =>
  game.levels.flatMap((level) => ("quests" in level ? Object.entries(level.quests) : []));
