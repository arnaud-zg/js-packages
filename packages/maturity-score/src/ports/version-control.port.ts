import type { Board } from "./output.port";

export interface Tag {
  name: string;
  /** When the tag was made. */
  date: Date;
}

/** A round's commit on its own branch, for `maturity-score pr`. */
export interface RoundBranch {
  branch: string;
  message: string;
  paths: string[];
  /** The branch is there already, from a round not merged yet: this round takes its place. */
  replace?: boolean;
}

/** The repository's history, as quests and `maturity-score --message` read it, and how `maturity-score pr` shares a round. */
export interface VersionControl {
  /** The tags whose name starts with `prefix`, oldest first. */
  tags: (prefix: string) => Promise<Tag[]>;
  /** The URL of the remote the repository pushes to, or `undefined` when it has none. */
  remoteUrl: () => Promise<string | undefined>;
  /** The commit message for a round. */
  commitMessage: (board: Board) => string;
  // Only `maturity-score pr` needs these three: a version control that only reads may leave them out.
  /** The work not committed yet, one line each; empty when the tree is clean. */
  changes?: () => Promise<string>;
  /** The branch checked out. */
  currentBranch?: () => Promise<string>;
  /** Commits `paths` alone on a new `branch` from here, pushes it, and comes back to a clean tree. */
  pushBranch?: (change: RoundBranch) => Promise<void>;
}

/** What an adapter is lent: the repository root, and a way to run a command in it. */
export interface Repository {
  cwd: string;
  run: (command: string, args: readonly string[]) => Promise<string>;
}

/** Builds the version control of one repository, such as `git()` from `@maturity-score/git`. */
export type VersionControlAdapter = (repository: Repository) => VersionControl;
