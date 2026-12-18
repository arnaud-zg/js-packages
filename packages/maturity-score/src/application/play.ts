import type { QuestResult } from "../domain/game";
import type { Board, BoardRow, OutputContext } from "../ports/output.port";
import type { QuestContext } from "../ports/quest.port";
import type { Save, SaveStore } from "../ports/save.port";
import type { Game } from "./define-game";
import { byRank, keepLast, standing } from "../domain/game";
import { levelRules, questsOf } from "./define-game";

export interface PlayPorts {
  context: QuestContext;
  save: SaveStore;
  write: OutputContext["write"];
}

/**
 * Plays one round: every quest of every subject, all at once. A quest that throws keeps its last
 * value. Then the board is ranked, saved and shown.
 */
export const play = async (game: Game, { context, save, write }: PlayPorts): Promise<Board> => {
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

  const board: Board = { playedAt, levels, rows: rows.sort(byRank) };
  const saved: Save = {
    playedAt,
    subjects: Object.fromEntries(
      board.rows.map((row) => [row.id, { level: row.standing.level, results: row.results }]),
    ),
  };
  await save.write(saved);
  for (const output of game.outputs ?? []) await output(board, { cwd: context.cwd, write });
  return board;
};

/** Commitlint's default `header-max-length`. */
const HEADER_MAX = 100;

/**
 * `chore(maturity-score): shiplane reached Hatchling 🐣`, or `chore(maturity-score): play a round`
 * when nobody levelled up. With a scope, and a header of 100 characters at most: when the level-ups
 * do not fit, the header counts them and the body lists them, one a line.
 */
export const commitMessage = (board: Board): string => {
  const ups = board.rows
    .filter((row) => row.standing.levelledUp)
    .map(({ id, standing: { reached } }) => `${id} reached ${reached.name} ${reached.icon}`);
  const header = (subject: string) => `chore(maturity-score): ${subject}`;
  if (ups.length === 0) return header("play a round");
  const all = header(ups.join(", "));
  if ([...all].length <= HEADER_MAX) return all;
  return `${header(`${ups.length} subjects levelled up`)}\n\n${ups.map((up) => `- ${up}`).join("\n")}`;
};
