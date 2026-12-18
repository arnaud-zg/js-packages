import type { Board } from "./output.port";

/** Writes the commit message for a round: `maturity-score --message` prints it. */
export type CommitMessage = (board: Board) => string;
