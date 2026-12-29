import type { StepQuests } from "./stepQuests";

/** Where an app runs, as its repository names it. */
export type Environment = string;

/** An app's way to its users. */
export interface DeployFlow {
  /** The environments in promotion order: a release deploys to the first. */
  path: readonly [Environment, ...Environment[]];
  /** The one users are on: guarded. Null when nothing is promoted to them. */
  users: Environment | null;
  /** The ones a release may skip, when its person agrees; every other one is required. */
  optional?: readonly Environment[];
  /**
   * The ones a release to merges its own PR, from a laptop or a run. A run on the CI pipeline may
   * also make the version or tag it ships.
   */
  autoRelease?: readonly Environment[];
  /** What a version must meet before it goes to a step, for the steps that ask something. */
  quests?: Readonly<Record<Environment, StepQuests>>;
}

/** Where a release deploys. */
export const entryOf = ({ path }: DeployFlow): Environment => path[0];

/** The environment a version runs on before this one, or null for the first. */
export const previousOf = ({ path }: DeployFlow, environment: Environment): Environment | null =>
  path[path.indexOf(environment) - 1] ?? null;

/** Whether users are on it: its name is typed, and --yes refused. */
export const reachesUsers = ({ users }: DeployFlow, environment: Environment) =>
  users === environment;

/** The steps every release goes through, in order: the optional ones are left out. */
export const requiredSteps = ({ path, optional = [] }: DeployFlow): Environment[] =>
  path.filter((step) => !optional.includes(step));

/** Where a release gets its version and its tag: the first required step. Every later one ships that tag. */
export const releaseStepOf = (flow: DeployFlow): Environment =>
  requiredSteps(flow)[0] ?? entryOf(flow);

/** Whether a step only gets what a required step before it ran: a tag that is there already. */
export const getsTheTag = (flow: DeployFlow, step: Environment) =>
  requiredSteps(flow).indexOf(step) > 0;

/** A name at the start of a sentence: `Staging`. */
export const capitalized = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`;

/** Whether a release merges its own PR, from a laptop or a run: never when someone else approves it. */
export const mergesReleasePr = (flow: DeployFlow, approval: "none" | "required" | undefined) =>
  approval !== "required" && (flow.autoRelease?.includes(releaseStepOf(flow)) ?? false);
