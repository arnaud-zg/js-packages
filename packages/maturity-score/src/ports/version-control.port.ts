import type { Board } from "./output.port";

export interface Tag {
  name: string;
  /** When the tag was made. */
  date: Date;
}

/** The repository's history, as quests and `maturity-score --message` read it. */
export interface VersionControl {
  /** The tags whose name starts with `prefix`, oldest first. */
  tags: (prefix: string) => Promise<Tag[]>;
  /** The URL of the remote the repository pushes to, or `undefined` when it has none. */
  remoteUrl: () => Promise<string | undefined>;
  /** The commit message for a round. */
  commitMessage: (board: Board) => string;
}

/** What an adapter is lent: the repository root, and a way to run a command in it. */
export interface Repository {
  cwd: string;
  run: (command: string, args: readonly string[]) => Promise<string>;
}

/** Builds the version control of one repository, such as `git()` from `@maturity-score/git`. */
export type VersionControlAdapter = (repository: Repository) => VersionControl;
