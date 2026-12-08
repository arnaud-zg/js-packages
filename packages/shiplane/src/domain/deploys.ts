import type { DeployFlow, Environment } from "./environment";
import { previousOf } from "./environment";

/** The run name the deploy workflows set, so the Actions list says which version went where. */
export const deployRunTitle = (tag: string, environment: Environment) =>
  `Deploy ${tag} to ${environment}`;

export type DeployState = "none" | "running" | "done";

/** How long a deploy record may stay in progress before its run counts as stopped: an hour. */
const ABANDONED_AFTER_MS = 60 * 60 * 1000;

/** The time before which a record still in progress was left by a run that stopped. */
export const abandonedBefore = (now: Date) => new Date(now.getTime() - ABANDONED_AFTER_MS);

/**
 * A destination: one platform in one environment, `<provider>/<environment>`. A deploy
 * is recorded under it, so each platform shows on its own row.
 */
export const destinationOf = (provider: string, environment: Environment) =>
  `${provider}/${environment}`;

/** Every destination of these providers in these environments, provider by provider. */
export const destinationsOf = (providers: readonly string[], path: readonly Environment[]) =>
  providers.flatMap((provider) => path.map((environment) => destinationOf(provider, environment)));

/** Every name a provider's deploys to an environment were recorded under: its destination, then the plain environment. */
export const recordedNames = (provider: string, environment: Environment): Environment[] => [
  destinationOf(provider, environment),
  environment,
];

// INACTIVE: a later deploy to the same environment superseded a successful one.
const DEPLOYED = new Set(["SUCCESS", "ACTIVE", "INACTIVE"]);
const DEPLOYING = new Set(["IN_PROGRESS", "QUEUED", "PENDING", "WAITING"]);

/** One version on one environment, from the states of its GitHub deployments. */
export const deployState = (states: string[]): DeployState => {
  if (states.some((state) => DEPLOYED.has(state))) return "done";
  return states.some((state) => DEPLOYING.has(state)) ? "running" : "none";
};

export type WebShip = "deploy" | "deploying" | "shipped" | "not-on-previous";

/** What one web app's tagged version still needs on an environment. */
export const webShip = ({
  environment,
  flow,
  run,
  onPrevious,
}: {
  environment: Environment;
  flow: DeployFlow;
  /** Its deploy on that environment: none yet, queued or waiting on the approval gate, or done. */
  run: DeployState;
  /** The environment before this one runs it. */
  onPrevious: boolean;
}): WebShip => {
  if (run === "done") return "shipped";
  if (run === "running") return "deploying";
  if (previousOf(flow, environment) !== null && !onPrevious) return "not-on-previous";
  return "deploy";
};

/** Whether a diff only moves version files: the code is still the code a release named. */
export const onlyVersionFiles = (files: string[], versionFiles: ReadonlySet<string>) =>
  files.every((file) => versionFiles.has(file));

/** How a unit ships: through the flow's CI pipeline, or from this machine. */
export type DeployPath = "ci" | "local";

/** How this run deploys: --via when given, the CI pipeline under --yes, otherwise asked (null). */
export const deployVia = ({ via, yes }: { via: DeployPath | undefined; yes: boolean }) =>
  via ?? (yes ? ("ci" as const) : null);

export interface ShipItem {
  /** The unit's name. */
  app: string;
  tag: string;
  /** An EAS build, an over-the-air update, or a web deploy. */
  kind: "build" | "update" | "deploy";
}

/** An EAS build runs on EAS whichever way: only updates and web deploys have a path to pick. */
export const needsPath = (items: ShipItem[]) => items.some(({ kind }) => kind !== "build");

/** This machine builds its checkout, so it ships only while that is the tagged code. */
export const shipsFrom = (
  path: DeployPath,
  { sinceTagOnlyVersionFiles }: { sinceTagOnlyVersionFiles: boolean },
) => path === "ci" || sinceTagOnlyVersionFiles;
