import type { Environment } from "../domain/environment";
import type { AnyDeliveryAdapter } from "../modules/suggest";
import type { Files } from "../ports/files.port";
import type { Shell } from "../ports/shell.port";
import type { Output, Progress, Prompter } from "../ports/terminal.port";
import type { ToolReleases } from "../ports/tool-releases.port";
import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";

/** What setting a release up needs: the repository, the person, the adapters setup can offer. */
export interface SetupContext {
  root: string;
  files: Files;
  shell: Shell;
  prompter: Prompter;
  output: Output;
  /** The official delivery adapters, offered to folders before any config exists. */
  adapters: AnyDeliveryAdapter[];
  /** Loads the release as the files now say. */
  load: () => Promise<Release>;
  /** Spinners while setup waits; plain steps when absent. */
  progress?: Progress;
  /** A release's context, for the rehearsal's plan; without it, the plan is not rehearsed. */
  compose?: (release: Release) => ReleaseContext;
  /** The environments apps go through, as the command line names them; asked when absent. */
  environments?: readonly Environment[];
  /** The shiplane running, which the caller workflow pins; none is written or checked without it. */
  version?: string;
  /** Where doctor looks up the newest release of each tool; never looked up when absent. */
  toolReleases?: ToolReleases;
}
