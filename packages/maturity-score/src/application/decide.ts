import type { QuestResult } from "../domain/game";
import type { Quest, QuestContext } from "../ports/quest.port";
import { keepLast, standing } from "../domain/game";
import { checkLevels } from "./define-game";

/** A level to decide with, and the quests that reach it. */
export interface DecisionLevel<Asked> {
  name: string;
  quests: Readonly<Record<string, Quest<Asked>>>;
}

/** Where everything starts, then each level above it, in order. */
export type DecisionLevels<Asked> = readonly [{ name: string }, ...DecisionLevel<Asked>[]];

export interface Decided {
  /** Index of the level reached in `levels`, 0 for the starting one. */
  level: number;
  /** Its name. */
  reached: string;
  /** The first quest still to meet toward the next level; absent at the top. */
  next?: { quest: string; evidence: string };
  /** Every quest's answer, under its name. */
  results: Record<string, QuestResult>;
}

/**
 * Asks every quest about one thing, now, and says the level it reached. It reads no config and
 * writes nothing. A quest that throws is not met: unlike a badge, a decision never rests on an
 * answer from before.
 */
export const decide = async <Asked>({
  levels,
  about,
  context,
}: {
  levels: DecisionLevels<Asked>;
  about: Asked;
  context: QuestContext;
}): Promise<Decided> => {
  checkLevels(levels);
  const rules = levels.map((level) => ({
    name: level.name,
    icon: "",
    quests: "quests" in level ? Object.keys(level.quests) : [],
  }));
  const quests = levels.flatMap((level) => ("quests" in level ? Object.entries(level.quests) : []));
  const checkedAt = context.now.toISOString();
  const answers = await Promise.all(
    quests.map(async ([name, quest]): Promise<[string, QuestResult]> => {
      try {
        const { met, evidence } = await quest.check(about, context);
        return [name, { met, evidence, checkedAt }];
      } catch (error) {
        return [name, keepLast(error, undefined, checkedAt)];
      }
    }),
  );
  const results = Object.fromEntries(answers);
  const { level, reached, next } = standing(rules, results);
  return { level, reached: reached.name, ...(next ? { next } : {}), results };
};
