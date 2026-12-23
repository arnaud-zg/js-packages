import type { QuestResult } from "../domain/game";

export interface SavedSubject {
  level: number;
  /** The level was reached in this round. */
  levelledUp?: boolean;
  results: Record<string, QuestResult>;
}

/** The last play, kept so a failed quest keeps its value and a level up can be told. */
export interface Save {
  playedAt: string;
  subjects: Record<string, SavedSubject>;
}

export interface SaveStore {
  read: () => Promise<Save | undefined>;
  write: (save: Save) => Promise<void>;
}
