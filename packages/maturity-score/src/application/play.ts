import type { QuestResult } from "../domain/game";
import type { Board, BoardRow, OutputContext } from "../ports/output.port";
import type { QuestContext } from "../ports/quest.port";
import type { Save, SaveStore } from "../ports/save.port";
import type { Game } from "./define-game";
import { byRank, keepLast, sameAnswers, standing } from "../domain/game";
import { levelRules, questsOf } from "./define-game";

export interface PlayPorts {
  context: QuestContext;
  save: SaveStore;
  write: OutputContext["write"];
  /** When every answer is the last round's, keep that round's dates, so its files do not change. */
  keepDates?: boolean;
}

/** The last round, when this one found nothing new. */
const unchanged = (rows: readonly BoardRow[], last: Save | undefined): Save | undefined =>
  last &&
  rows.length === Object.keys(last.subjects).length &&
  rows.every((row) => {
    const before = last.subjects[row.id];
    return before?.level === row.standing.level && sameAnswers(row.results, before.results);
  })
    ? last
    : undefined;

/**
 * Plays one round: every quest of every subject, all at once. A quest that throws keeps its last
 * value. Then the board is ranked, saved and shown.
 */
export const play = async (
  game: Game,
  { context, save, write, keepDates = false }: PlayPorts,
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

  const same = keepDates ? unchanged(rows, last) : undefined;
  const board: Board = {
    playedAt: same?.playedAt ?? playedAt,
    levels,
    rows: rows
      .map((row) => ({ ...row, results: same?.subjects[row.id]?.results ?? row.results }))
      .sort(byRank),
  };
  const saved: Save = {
    playedAt: board.playedAt,
    subjects: Object.fromEntries(
      board.rows.map((row) => [row.id, { level: row.standing.level, results: row.results }]),
    ),
  };
  await save.write(saved);
  for (const output of game.outputs ?? []) await output(board, { cwd: context.cwd, write });
  return board;
};
