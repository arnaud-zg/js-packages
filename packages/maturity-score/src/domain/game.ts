// The rules of the game: what level a subject stands on, its XP and its next quest. No I/O here.

/** What one quest found for one subject. */
export interface QuestResult {
  met: boolean;
  /** One short line a person can act on: "1 more release (2 in 3 months)". */
  evidence: string;
  /** When it was found, as an ISO date. */
  checkedAt: string;
  /** The quest could not be checked this time, so this is the last value found. */
  stale?: boolean;
}

/** A level and the quests that reach it. The first level is where every subject starts. */
export interface LevelRule {
  name: string;
  icon: string;
  /** What to do on reaching it: "release 1.0.0". */
  hint?: string;
  quests: string[];
}

export interface Standing {
  /** Index of the level reached, 0 for the starting one. */
  level: number;
  /** The level reached. */
  reached: LevelRule;
  /** Quests met toward the next level, out of `of`. Both 0 at the top level. */
  xp: number;
  of: number;
  /** The first quest still to meet toward the next level. */
  next?: { quest: string; evidence: string };
  /** The level is higher than at the last play. */
  levelledUp: boolean;
}

/**
 * A subject stands on the highest level whose quests, and every quest below it, are all met. XP
 * counts the quests met toward the level above.
 */
export const standing = (
  levels: readonly LevelRule[],
  results: Readonly<Record<string, QuestResult>>,
  previousLevel?: number,
): Standing => {
  const [start] = levels;
  if (start === undefined) throw new Error("A game needs at least one level.");
  const met = (quest: string) => results[quest]?.met === true;
  let level = 0;
  let reached = start;
  for (const [index, rule] of levels.entries()) {
    if (index === 0) continue;
    if (!rule.quests.every(met)) break;
    [level, reached] = [index, rule];
  }

  const quests = levels[level + 1]?.quests ?? [];
  const missing = quests.find((quest) => !met(quest));
  return {
    level,
    reached,
    xp: quests.filter(met).length,
    of: quests.length,
    ...(missing === undefined
      ? {}
      : { next: { quest: missing, evidence: results[missing]?.evidence ?? "not checked yet" } }),
    levelledUp: previousLevel !== undefined && level > previousLevel,
  };
};

/**
 * A quest that could not be checked keeps its last value, and says so: a failed check never takes
 * a level away, nor gives one. Failing again changes nothing more.
 */
export const keepLast = (
  error: unknown,
  last: QuestResult | undefined,
  checkedAt: string,
): QuestResult => {
  if (last?.stale) return last;
  const reason = error instanceof Error ? error.message : String(error);
  return last === undefined
    ? { met: false, evidence: `could not check: ${reason}`, checkedAt, stale: true }
    : {
        ...last,
        stale: true,
        evidence: `${last.evidence} (kept from ${last.checkedAt.slice(0, 10)}: ${reason})`,
      };
};

/** What counts as news between two rounds: `answers`, any word of one; `quests`, one met or lost. */
export type News = "answers" | "quests";

/** Whether nothing is new since `last`. When the answers were found never counts. */
export const nothingNew = (
  now: Readonly<Record<string, QuestResult>>,
  last: Readonly<Record<string, QuestResult>>,
  news: News,
): boolean =>
  Object.keys(now).length === Object.keys(last).length &&
  Object.entries(now).every(([quest, { met, evidence, stale }]) => {
    const before = last[quest];
    if (before?.met !== met) return false;
    return news === "quests" || (before.evidence === evidence && before.stale === stale);
  });

/** `▰▰▱` for 2 of 3. */
export const xpBar = (xp: number, of: number): string => "▰".repeat(xp) + "▱".repeat(of - xp);

/** Where to show a subject: by level, then XP, then name. */
export const byRank = <T extends { id: string; standing: Standing }>(a: T, b: T): number =>
  b.standing.level - a.standing.level ||
  b.standing.xp / (b.standing.of || 1) - a.standing.xp / (a.standing.of || 1) ||
  a.id.localeCompare(b.id);
