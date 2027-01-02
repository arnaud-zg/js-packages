import type { Open } from "../modules/module";
import type { CiPipelinePort } from "../ports/ci-pipeline.port";
import type { CodeHostPort } from "../ports/code-host.port";
import type { Files } from "../ports/files.port";
import type { Runtime } from "../ports/runtime.port";
import type { Shell } from "../ports/shell.port";
import type { SourceControlPort } from "../ports/source-control.port";
import type { Clock, Output, Progress, Prompter } from "../ports/terminal.port";
import type { ToolReleases } from "../ports/tool-releases.port";
import type { VersioningPort } from "../ports/versioning.port";
import type { Release } from "./config/loadRelease";

/** Everything a use case reads and drives: the release as written, its services, the person. */
export interface ReleaseContext {
  release: Release;
  /** Reads the release from disk again: a pull moves the versions a merged release PR brought. */
  load: () => Promise<Release>;
  services: Services;
  /** Creates the port an adapter gives, for this repository. */
  open: Open;
  prompter: Prompter;
  output: Output;
  /** Where the release is: its stage, what it reads or runs, the mascot's mood. */
  progress: Progress;
  clock: Clock;
  /** Runs the jobs plugins return, when they run from this machine. */
  shell: Shell;
  /** The repository's files, as a branch release writes and puts back its versions. */
  files: Files;
  /** The files of another checkout, such as a tag's, by its root; `files` serves it too when unset. */
  filesAt?: (root: string) => Files;
  /**
   * The one runtime the builds run on, such as Node.js, checked against what the packages ask of
   * it. Not shiplane's own engine: the toolchain of the repository being released.
   */
  runtime: Runtime;
  /** Where the newest release of each tool the adapters run is looked up. */
  toolReleases: ToolReleases;
  options: {
    /** Answers yes to every confirmation; where users are never accepts it. */
    yes: boolean;
    /** The person already agreed to this whole release: nothing asks whether to go on. */
    agreed?: boolean;
    /** Releases the units named or picked and nothing linked to them: `--only`. */
    only?: boolean;
    /** Running inside GitHub Actions: a ship runs on this runner, never dispatching another. */
    ci: boolean;
    /** Follows the runs a ship starts on the CI pipeline: true always, false never; in a terminal when unset. */
    watch?: boolean;
    /** A one-time code from `--otp`, handed to every command that asks for one, such as npm's writes. */
    otp?: string;
    /** Commands run without showing their output; a failed one shows what it printed. */
    quiet?: boolean;
  };
}

/** The ports the release flow runs on. */
export interface Services {
  sourceControl: SourceControlPort;
  codeHost: CodeHostPort;
  ciPipeline: CiPipelinePort;
  versioning: VersioningPort;
}
