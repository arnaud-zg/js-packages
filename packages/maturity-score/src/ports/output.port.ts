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
  playedAt: string;
  levels: LevelRule[];
  rows: BoardRow[];
}

export interface OutputContext {
  cwd: string;
  /** Writes a file under the game's folder. */
  write: (file: string, content: string) => Promise<void>;
}

/** Shows the board somewhere: a badge, a leaderboard. */
export type Output = (board: Board, context: OutputContext) => Promise<void>;
