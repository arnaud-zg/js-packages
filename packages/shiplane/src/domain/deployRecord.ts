import type { DeployPath, DeployState } from "./deploys";
import type { Environment } from "./environment";

/** How a recorded ship stands. */
export type DeployStatus = "in-progress" | "success" | "failed";

/**
 * What shiplane writes with each ship, for every kind of unit, from this machine or the CI pipeline.
 * The code host already keeps the commit, the status and the date.
 */
export interface RecordDetails {
  /** So later versions still read what this one wrote. */
  format: 1;
  /** The unit's name: `api`. */
  unit: string;
  /** `1.3.0`, or a test version such as `1.3.0-<step>.1`. */
  version: string;
  /** The branch it ships from: the default one, or the one a try ships. */
  branch: string;
  environment: Environment;
  /** `fly`, `npm`, `eas`. */
  provider: string;
  /** Its name there, such as the Fly app or the published package. */
  target: string;
  /** Where to open it; null when there is none. */
  url: string | null;
  /** Where its commands run: how the next run checks how it ended. */
  via: DeployPath;
  /** What a person still has to do before it is out, such as approving it on npm. */
  awaits?: string;
  /** The name a try went under, so it is taken down there whatever the config says since. */
  under?: string;
  /** A try taken down: its place holds nothing from here. */
  removed?: true;
}

/** A ship as the code host keeps it. */
export interface SavedDeploy {
  id: string;
  /** The tag or the commit that shipped. */
  ref: string;
  /** `<provider>/<environment>`. */
  destination: Environment;
  commit: string;
  status: DeployStatus;
  /** When it started, as an ISO date. */
  at: string;
  /** The CI run doing it, once it runs. */
  logUrl?: string;
  /** Null on a record written before shiplane kept these, or by someone else. */
  details: RecordDetails | null;
}

const STATES: Record<DeployStatus, DeployState> = {
  "in-progress": "running",
  success: "done",
  failed: "none",
};

/** A record's status as the ship rules read it. */
export const stateOf = (status: DeployStatus): DeployState => STATES[status];

const text = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The details a record holds, or null for anything shiplane did not write in this format. */
export const readDetails = (value: unknown): RecordDetails | null => {
  if (typeof value !== "object" || value === null) return null;
  const read: Record<string, unknown> = { ...value };
  const { unit, version, branch, environment, provider, target, url, via, awaits, under } = read;
  if (read.format !== 1 || (via !== "ci" && via !== "local")) return null;
  if (!text(unit) || !text(version) || !text(branch) || !text(environment)) return null;
  if (!text(provider) || !text(target)) return null;
  return {
    format: 1,
    unit,
    version,
    branch,
    environment,
    provider,
    target,
    url: text(url) ? url : null,
    via,
    ...(text(awaits) ? { awaits } : {}),
    ...(text(under) ? { under } : {}),
    ...(read.removed === true ? { removed: true as const } : {}),
  };
};
