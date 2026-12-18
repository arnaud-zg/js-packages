import type { PlannedChangeset } from "../domain/changes";
import type { DeployFlow, Environment } from "../domain/environment";
import type { PerPlatform } from "../domain/toolVersions";
import type { ReleaseUnit } from "../domain/unit";
import type { Adapter, AdapterContext } from "./adapter.port";
import type { CiPipelinePort } from "./ci-pipeline.port";
import type { CodeHostPort } from "./code-host.port";
import type { FailureHint, Shell } from "./shell.port";
import type { SourceControlPort } from "./source-control.port";
import type { Choice } from "./terminal.port";
import type { ToolSource } from "./tool-releases.port";

/** One command, as data: run here, printed by a dry run, mirrored by a CI workflow. */
export interface Command {
  command: string;
  args: string[];
  /** Relative to the repository root; the root itself when absent. */
  cwd?: string;
  env?: Record<string, string>;
  /** Variables passed as `<flag> NAME=value` when set; a plan shows only `NAME=$NAME`. */
  secrets?: { flag: string; name: string }[];
  /**
   * How it takes a one-time code: `--otp` is passed in the variable `readsFrom`, and an error that
   * holds `says`, such as npm's `EOTP`, fails the run naming `--otp`.
   */
  asksForCode?: { says: string; readsFrom: string };
  /** What its errors say when its work is already done, such as npm's `cannot publish over`: it counts as done. */
  alreadyDone?: string;
  /**
   * What a failure means, found by what it printed: the first entry whose `says` it printed is said,
   * with `run`, the command that fixes it or shows more.
   */
  explains?: Explanation[];
}

/** What a failure means when the command printed `says`, and what to run about it. */
export interface Explanation extends FailureHint {
  says: string;
}

/** What shipping one tag to one environment takes. Built, never run, by an adapter. */
export interface Job {
  /** What a person reads: "deploy api@0.4.2 to acme-api (Fly)". */
  label: string;
  /**
   * What needs no sign-in, run before `local`: a try runs every package's first, so the
   * writes that need a one-time code go back to back, such as packing before publishing.
   */
  before?: Command[];
  /** The commands this machine runs, in order. */
  local: Command[];
  /** The ref the CI pipeline's ship workflow runs these commands from; absent when only here can. */
  ci?: { ref: string };
  /**
   * `local` publishes what the unit's build wrote: without a `prepare` in the config, shiplane
   * first builds it when that build is missing or older than its sources.
   */
  needsBuild?: boolean;
  /** Record the deploy in the host's deploy records once it ran from this machine. */
  record?: boolean;
  /** Runs after `local` whether it failed or not, such as putting a manifest back. */
  cleanup?: Command[];
  /**
   * What a person still has to do before the release goes out, such as approving a staged upload:
   * shiplane says it instead of telling them it ships on its own.
   */
  awaitsApproval?: string;
  /**
   * Its platform goes on once the commands end, such as a store build: the deploy stays in progress
   * until the platform says how it went.
   */
  endsLater?: boolean;
  /**
   * Files as this job needs them, by path from the root: written before its commands and put back
   * after, such as the app version a build reads. Never committed.
   */
  files?: Readonly<Record<string, string>>;
}

/** What an adapter is told when asked for its jobs. */
export interface JobInput<Options> {
  unit: ReleaseUnit;
  /** The tag being shipped: `<unit>@<version>`. */
  tag: string;
  environment: Environment;
  /** The unit's options for that environment, per-environment values picked, references filled. */
  options: Options;
  /** The commit this machine is on. */
  commit: string;
  /** The branch releases start from: main or master, as git reports it. */
  defaultBranch: string;
  /** The way to users the environment is on. */
  flow: DeployFlow;
  /**
   * A branch release for testers: a registry publishes under this dist-tag instead of the
   * environment's, and moves no other tag.
   */
  distTag?: string;
  /**
   * Which step of `releasePath` it ships: `test` before the last one, at a test version, and `users`
   * on the last. Unset outside a release path, and for a try.
   */
  step?: "test" | "users";
  /** For a try: the first step of the unit's path, whose values it takes when it has none. */
  basedOn?: Environment;
  /** Set when `shiplane try` ships a branch: the name it goes under, safe in an address. */
  trying?: string;
}

/**
 * Where a ship its platform goes on with stands. `failed` when the platform saw it fail; `absent` when
 * it is sure it has nothing of it: never sent, refused, or the command that sends it still runs;
 * `unknown` when it cannot say right now, such as a listing that needs a sign-in this machine lacks.
 * An adapter that never answers `unknown` keeps working: its `absent` is read as sure.
 */
export type Progress = "deployed" | "running" | "failed" | "absent" | "unknown";

/** What a module's per-app stages may read and run. */
export interface DecideContext {
  root: string;
  shell: Shell;
  sourceControl: SourceControlPort;
  codeHost: CodeHostPort;
  ciPipeline: CiPipelinePort;
  units: readonly ReleaseUnit[];
  /** How a tag names a version, such as `{name}@{version}`. */
  tagFormat: string;
  /** Every file a release may move after a tag without changing what ships. */
  versionFiles: ReadonlySet<string>;
  /** The files changed between two commits that can reach what a unit ships. */
  changedCode: (unit: ReleaseUnit, from: string, to: string) => Promise<string[]>;
  now: () => Date;
  /** The port an adapter gives, created for this repository. */
  open: <Port>(adapter: Adapter<Port>) => Port;
}

/** How a version does where it runs, as its platform reports it. */
export interface Health {
  ok: boolean;
  /** What was measured, as a person reads it: "iOS 3 launches, 0 crashes". */
  summary: string;
  /** Why it looks unwell, when it does. */
  why?: string;
}

/** What a failure says, and what to run next. */
export interface Refusal {
  title: string;
  detail: string;
  commands: string[];
}

/** What a ship runs: a build, a submit or a publish from here; an update or a deploy asks how. */
export type ShipKind = "build" | "submit" | "publish" | "update" | "deploy";

/** What a unit needs on an environment, as its adapter decides. */
export type Decision =
  /**
   * Ship: a build, a submit or a publish runs from here; an update or a deploy asks how.
   * `notLocal` says why this machine cannot ship it, leaving the CI pipeline.
   */
  | {
      action: "ship";
      kind: ShipKind;
      jobs: Job[];
      notLocal?: string;
      /** Main moved past its tag: it ships from a fresh checkout of the tag, never this one. */
      fromTag?: boolean;
      /** A person already said go, such as by picking a retry: no "Ship …?" follows. */
      confirmed?: boolean;
    }
  /**
   * Nothing to do; the status says why. With `setup`, it cannot ship from here until a person runs
   * these steps once: it is left for a later run, and a release that ships a unit depending on it
   * stops before anything is written.
   */
  | { action: "none"; status: string; setup?: string[] }
  /**
   * A move only a person picks, such as how far a rollout goes: `lines` say where it stands, then
   * the question; an option with no jobs ships nothing and says `held`. A picked option's `then`
   * lines are said right after it.
   */
  | {
      action: "choose";
      lines: string[];
      question: string;
      suggested: string;
      options: (Choice<string> & { jobs: Job[]; then?: string[] })[];
      held: string;
      /** What an option with jobs ships; an update when absent. */
      kind?: ShipKind;
      notLocal?: string;
      /** Picking an option with jobs is the go-ahead: no "Ship …?" follows. */
      confirmed?: boolean;
      /** Said as a failure when nobody can answer (no terminal, or CI); held when absent. */
      unattended?: Refusal;
    }
  | ({ action: "fail" } & Refusal)
  /** A small PR has to merge first, such as moving a version; the adapter decides again after it. */
  | {
      action: "pull-request";
      question: string;
      branch: string;
      title: string;
      body: string;
      changesets: PlannedChangeset[];
      /** Writes its files and returns them, relative to the root. */
      write: () => Promise<string[]>;
    };

/** A question its detection answers first: the person sees why and may pick another option. */
export interface VersionChoice {
  question: string;
  options: Choice<string>[];
  suggested: string;
}

/** What an adapter adds to a release PR: changesets it writes, files it moves, what a person reads. */
export interface VersionContribution {
  blocked?: Refusal;
  /** Asked before the summary; the adapter runs again with the answer when it differs. */
  choice?: VersionChoice;
  added: PlannedChangeset[];
  writes: { label: string; run: () => Promise<void> }[];
  /** Lines under the unit in the summary. */
  summary: string[];
  /** The "On merge" cell of the release PR. */
  onMerge: string;
  /** A numbered step the release announces before anything runs. */
  step?: string;
}

/** A folder as `setup` shows it to an adapter, to recognise what ships from it. */
export interface FolderView {
  /** Relative to the root. */
  dir: string;
  name: string;
  /** Entries directly in it. */
  files: string[];
  has: (file: string) => boolean;
  read: (file: string) => string | null;
}

/** What an adapter recognised in a folder. */
export interface Detection {
  /**
   * `found`: a file only this target uses. `likely`: a strong sign, such as a static build's
   * config. `possible`: a weak one, such as a Dockerfile. The strongest is suggested.
   */
  certainty: "found" | "likely" | "possible";
  /** What was seen, as a person reads it: "fly.toml". */
  reason: string;
  /** Options read from what was seen; `questions` asks for the rest. */
  options: Record<string, unknown>;
  /** The environments what was seen names, such as a file per environment; setup starts from them. */
  environments?: string[];
}

/** An option `setup` asks for when nothing in the folder said it. */
export interface Question {
  key: string;
  message: string;
  initial?: string;
}

/** A tool or sign-in an adapter needs, checked by `shiplane doctor`. */
/** A check shiplane runs itself: one line for each thing not met, none when it is met. */
export interface Inspection {
  run: (where: AdapterContext) => Promise<string[]>;
}

/** A fix shiplane runs itself. `label` says what it does, such as `Create 6 statuses on acme/1`. */
export interface Repair {
  label: string;
  run: (where: AdapterContext) => Promise<void>;
}

export interface Requirement {
  label: string;
  /** Exits 0 when the requirement is met; or, run by shiplane itself, says what is not met. */
  check: Command | Inspection;
  /** What fixes it, offered to run. */
  fix?: Command | Repair;
  /**
   * Whether its fix needs no person, so it runs on its own where nobody answers: on a CI runner, or
   * with --yes. A person at a terminal is still asked first.
   */
  fixAlone?: boolean;
  /**
   * Whether the release goes on when it still fails: a side effect, such as a project board, is said
   * with its fix and skipped, never in the way of what ships.
   */
  optional?: boolean;
  /**
   * Why a runner cannot ship while the check fails, when its fix is a person's, on their own machine.
   * Checked as it ships, before anything is written, never as a tool to install.
   */
  help?: string;
  /**
   * How a Linux runner installs the tool when it is missing; `path` is the folder it lands in, put
   * first on PATH afterwards (`$NAME` reads a variable, such as `$HOME/.fly/bin`).
   */
  install?: { command: Command; path?: string };
  /** The variables a runner sets instead of signing in, such as `FLY_API_TOKEN`. */
  secrets?: string[];
  /** What the runner's token must be allowed, such as `{ contents: "write" }`. */
  permissions?: Record<string, "read" | "write">;
  /** Variables, not secrets, the runner takes from its CI's settings, such as `PUBLIC_API_URL`. */
  variables?: string[];
  /** The command-line tools it runs, each checked for its version before anything runs. */
  tools?: ToolVersion[];
}

/** A command-line tool an adapter runs, and the versions it works with. */
export interface ToolVersion {
  /** As a person types it: `gh`. */
  name: string;
  /** Prints the installed version, such as `gh --version`: its first version-like word is read. */
  version: Command;
  /** The oldest version with every subcommand and flag the adapter runs: older blocks the release. */
  minimum: string;
  /** Where its newest release is looked up; never looked up when absent. */
  latest?: ToolSource;
  /** What upgrades it, offered when it is below its minimum and shown when a newer one is out. */
  upgrade: PerPlatform<Command>;
  /** What installs it when it is missing; its upgrade when absent. */
  install?: PerPlatform<Command>;
}

declare const perEnvironment: unique symbol;

/** A value per environment, keyed by the repository's own names. */
export type PerEnvMap<Value> = Record<Environment, Value> & { readonly [perEnvironment]: true };

/** A value per environment becomes the value itself, at any depth. */
export type Resolved<Value> =
  Value extends PerEnvMap<infer Inner>
    ? Resolved<Inner>
    : Value extends readonly (infer Item)[]
      ? Resolved<Item>[]
      : Value extends object
        ? { [Key in keyof Value]: Resolved<Value[Key]> }
        : Value;

/** What a tag lands on: `acme-api` at `https://acme-api.fly.dev`. */
export interface Target {
  /** Its real name on the platform: the Fly app, the Pages project, the published package. */
  name: string;
  /** Where to open it; null when there is nothing to open. */
  url: string | null;
}

/** What every delivery port does: say where a tag lands, and build the jobs that ship it. */
export interface Delivery<Options = Record<string, unknown>> {
  /** Where a tag lands, as a person reads it. */
  describe(input: JobInput<Options>): string;
  /**
   * What a tag lands on, kept in its deploy record: its name on the platform, and where to open it.
   * What `describe` says, with no address, when unset.
   */
  target?(input: JobInput<Options>): Target;
  /** What shipping a tag runs: commands as data, never run by the adapter itself. */
  jobs(input: JobInput<Options>): Job[];
  /** What takes a branch's try down, for an adapter whose `tries` gives each branch its own address. */
  removeTry?(context: DecideContext, input: JobInput<Options>): Promise<Command[]>;
}
