import type { DisplayChoice } from "../../domain/display";
import type { ReleasePath } from "../../domain/releasePath";
import type { ReleasePathFromPreset, ReleasePathPresetName } from "../../domain/releasePathPresets";
import type { TagFormatName } from "../../domain/tags";
import type { TryName } from "../../domain/tries";
import type { Feature, ReleaseFlow, ReleaseModule } from "../../modules/module";
import type { Runtime } from "../../ports/runtime.port";

/** How a repository releases: the flow, what gets released in order, and what happens around it. */
export interface ReleaseConfig {
  /** Folders to look in, `dir/*` or exact. Without it, the workspace file decides. */
  units?: string[];
  /** How the release itself runs: an adapter per port, each from its plugin. */
  flow: ReleaseFlow;
  /** What gets released, in this order. The first app is the repository's Latest release. */
  modules: ReleaseModule[];
  /** What happens around a release, after the ship, in this order. */
  features?: Feature[];
  /**
   * The steps a release goes through, in order, under names of your own: its version is made at the
   * first required one, each promote takes that same tag to the next, and the last one is where users
   * are. `{ name: "<first>", optional: true }` is a step for temporary test versions, never promoted.
   * Needed as soon as an app deploys: packages alone go straight to users without it. A module with
   * fewer steps names its own.
   *
   * Or a preset, each of its steps with `autoRelease`: `src/domain/releasePathPresets.ts`
   * lists them. `{ preset: "<name>", steps: { alpha: false, rc: { autoRelease: false } } }` leaves a
   * step out and changes another.
   */
  releasePath?: ReleasePath | ReleasePathPresetName | ReleasePathFromPreset;
  /**
   * How a tag names a version: `"package"` (`{name}@{version}`, the default), `"plugin"` (`{name}--v{version}`), `"single"` (`v{version}`, one unit only), `"module"` (`{name}/v{version}`), or a format of your own.
   */
  tag?: TagFormatName | (string & {});
  /** How much the release says while it runs; `--verbose` and `--mascot` (or `--no-…`) override. */
  display?: DisplayChoice;
  /**
   * How a unit ships when both ways can: `"ci"` (the flow's CI pipeline, such as GitHub Actions) or
   * `"local"` (this machine). Without it, each ship asks. `--via` still wins for one run; a way that
   * cannot ship takes the other.
   */
  via?: "ci" | "local";
  /**
   * Whether a ship follows the runs it starts on the CI pipeline (such as GitHub Actions) live, until
   * they end: `true` follows them all at once, even without a terminal; `false` never follows and
   * prints the command to list them. Without it, a ship follows them in a terminal or with `--yes`,
   * Enter to stop. `--watch` and `--no-watch` still win for one run. A failed run fails the ship.
   */
  watch?: boolean;
  /**
   * The one runtime the builds run on, checked against what the packages ask of it, such as
   * `nodeRuntime({ versions: ["~/tools/node/*"] })`. When the one on PATH does not fit, the newest
   * installed version that does is used. Unset: `nodeRuntime()`. Another language is another
   * runtime adapter.
   */
  runtime?: Runtime;
  /**
   * A shell command run from the root before each unit ships from this machine (a laptop or a
   * runner), never before a CI dispatch: `{unit}` is the unit's name, `{dir}` its folder from the
   * root, such as `"pnpm --filter {unit}... build"`. A failure fails that unit.
   */
  prepare?: string;
  /** The labels a release PR carries, such as `["type: chore"]`, each made when missing; none when unset. */
  prLabels?: readonly string[];
  /**
   * The part of a branch its try is named after. `"end-of-branch"`, the default, keeps what follows
   * the last `/`: `feat/login` is tried as `login`. `"full-branch"` keeps all of it: `feat-login`.
   * A function returns the part to keep, or nothing for the default.
   */
  tryName?: TryName;
  /**
   * Whether each release takes down the finished tries of its apps: merged and released, closed, or
   * with no pull request for a week. True when unset.
   */
  cleanTries?: boolean;
}

export const defineRelease = (config: ReleaseConfig): ReleaseConfig => config;
