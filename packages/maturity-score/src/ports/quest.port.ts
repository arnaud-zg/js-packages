import type { Subject } from "../domain/subject";
import type { VersionControl } from "./version-control.port";

/** What the core lends a quest, so tests can hand it fakes. */
export interface QuestContext {
  /** The day the game is played. */
  now: Date;
  /** The repository root. */
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
  fetch: typeof globalThis.fetch;
  /** Runs a command in `cwd` and returns its standard output; rejects when it fails. */
  run: (command: string, args: readonly string[]) => Promise<string>;
  /** The repository's tags and remote. */
  versionControl: VersionControl;
}

export interface QuestAnswer {
  met: boolean;
  /** One short line a person can act on. Says what is missing when not met. */
  evidence: string;
}

/**
 * One question asked of a subject, or of whatever `decide` is about. It reads, never writes, and throws when it cannot tell: the
 * core then keeps the last answer.
 */
export interface Quest<Asked = Subject> {
  check: (subject: Asked, context: QuestContext) => Promise<QuestAnswer>;
}
