import type { BumpLevel, PlannedChangeset, StatusPlan } from "../domain/changes";

/** The intent to release: changesets today. */
export interface VersioningPort {
  /** What a person does to queue a release, as they read it: "pnpm changeset". */
  readonly nextChange: string;
  /** Pending change files, by id, with their raw text. */
  pending: () => Promise<{ id: string; text: string }[]>;
  /**
   * What versioning would move, with these added and the `waits` held back, writing nothing. With
   * a `ceiling`, nothing moves by more than that level, whatever a change says. The packages in `behind` keep their version, though one they use moves.
   */
  plan: (
    added: PlannedChangeset[],
    held: PlannedChangeset[],
    ceiling?: BumpLevel,
    behind?: readonly string[],
  ) => Promise<StatusPlan>;
  /**
   * Writes `added`, versions everything but `held` up to `ceiling`, and leaves `held` pending and
   * the packages in `behind` at their version.
   */
  apply: (
    added: PlannedChangeset[],
    held: PlannedChangeset[],
    ceiling?: BumpLevel,
    behind?: readonly string[],
  ) => Promise<void>;
  /** Adds one pending changeset, as a person would with `pnpm changeset`. */
  write: (changeset: PlannedChangeset) => Promise<void>;
  /** Each workspace package's runtime workspace dependencies, by package name. */
  dependencies: () => Promise<Record<string, string[]>>;
  /**
   * The packages that always release at one version, by name, such as changesets' `fixed`; each
   * group's test versions share one number. Absent or empty when nothing is fixed.
   */
  fixedGroups?: () => Promise<readonly (readonly string[])[]>;
  /** Each workspace package's folder, relative to the root, by package name. */
  folders: () => Promise<Record<string, string>>;
  /** A pending changeset's file, relative to the root. */
  changesetFile: (id: string) => string;
  /** The changelog a unit keeps, to read release notes from. */
  changelogFile: (dir: string) => string;
}
