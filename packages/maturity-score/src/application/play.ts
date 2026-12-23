import type { News, QuestResult } from "../domain/game";
import type { Board, BoardRow, OutputContext } from "../ports/output.port";
import type { QuestContext } from "../ports/quest.port";
import type { Save, SaveStore } from "../ports/save.port";
import type { Game } from "./define-game";
import { byRank, keepLast, nothingNew, standing } from "../domain/game";
import { levelRules, questsOf } from "./define-game";

export interface PlayPorts {
  context: QuestContext;
  save: SaveStore;
  write: OutputContext["write"];
  /** What makes this round differ from the last. Default `answers`. */
  news?: News;
}

/** The last round, when this one found nothing new. */
const unchanged = (
  rows: readonly BoardRow[],
  last: Save | undefined,
  news: News,
): Save | undefined =>
  last &&
  rows.length === Object.keys(last.subjects).length &&
  rows.every((row) => {
    const before = last.subjects[row.id];
    return before?.level === row.standing.level && nothingNew(row.results, before.results, news);
  })
    ? last
    : undefined;

/**
 * Plays one round: every quest of every subject, all at once. A quest that throws keeps its last
 * value. Then the board is ranked, saved and shown. When nothing is new, the board is the last
 * round's, dates included, so no file changes.
 */
export const play = async (
  game: Game,
  { context, save, write, news = "answers" }: PlayPorts,
): Promise<Board> => {
  const playedAt = context.now.toISOString();
  const [subjects, last] = await Promise.all([game.subjects({ cwd: context.cwd }), save.read()]);
  const levels = levelRules(game);
  const quests = questsOf(game);

  const rows = await Promise.all(
    subjects.map(async (subject): Promise<BoardRow> => {
      const before = last?.subjects[subject.id];
      const answers = await Promise.all(
        quests.map(async ([name, quest]): Promise<[string, QuestResult]> => {
          try {
            const answer = await quest.check(subject, context);
            return [name, { met: answer.met, evidence: answer.evidence, checkedAt: playedAt }];
          } catch (error) {
            return [name, keepLast(error, before?.results[name], playedAt)];
          }
        }),
      );
      const results = Object.fromEntries(answers);
      return {
        id: subject.id,
        subject,
        standing: standing(levels, results, before?.level),
        results,
      };
    }),
  );

  const same = unchanged(rows, last, news);
  const board: Board = {
    playedAt: same?.playedAt ?? playedAt,
    levels,
    rows: rows
      .map((row) => {
        const before = same?.subjects[row.id];
        if (before === undefined) return row;
        const { results, level, levelledUp = false } = before;
        return { ...row, results, standing: { ...standing(levels, results, level), levelledUp } };
      })
      .sort(byRank),
  };
  const saved: Save = {
    playedAt: board.playedAt,
    subjects: Object.fromEntries(
      board.rows.map(({ id, standing: { level, levelledUp }, results }) => [
        id,
        { level, ...(levelledUp && { levelledUp }), results },
      ]),
    ),
  };
  await save.write(saved);
  for (const output of game.outputs ?? []) await output(board, { cwd: context.cwd, write });
  return board;
};
