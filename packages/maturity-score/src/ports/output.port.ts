import type { LevelRule, QuestResult, Standing } from "../domain/game";
import type { Subject } from "../domain/subject";

export interface BoardRow {
  id: string;
  subject: Subject;
  standing: Standing;
  results: Record<string, QuestResult>;
}

/** Everything one play found, ranked. */
export interface Board {
  /** When an answer last changed: a round that finds nothing new keeps the date of the one before. */
  playedAt: string;
  levels: LevelRule[];
  rows: BoardRow[];
}

export interface OutputContext {
  cwd: string;
  /** Writes a file under the game's folder, unless it holds that content already. */
  write: (file: string, content: string) => Promise<void>;
}

/** Shows the board somewhere: a badge, a leaderboard. */
export type Output = (board: Board, context: OutputContext) => Promise<void>;
