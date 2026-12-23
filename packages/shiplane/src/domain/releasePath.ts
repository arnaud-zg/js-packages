import type { DeployFlow, Environment } from "./environment";
import type { StepQuests } from "./stepQuests";
import { isStepQuests } from "./stepQuests";

/**
 * One step of a release path: its name when the step is required, or `{ name, optional: true }` when
 * a release may skip it. Its `quests` are asked before a version goes there. With `autoRelease`, a
 * run of the ship workflow naming units makes their test version itself, with nobody to ask.
 */
export type ReleaseStep =
  | Environment
  | { name: Environment; optional?: boolean; autoRelease?: boolean; quests?: StepQuests };

/** The steps a release goes through, in order: the last one is where users are. */
export type ReleasePath = readonly ReleaseStep[];

/**
 * The path of a release that names none: packages go straight to users. The only step shiplane
 * names itself, since somebody types it before anything reaches them.
 */
export const STRAIGHT_TO_USERS: DeployFlow = { path: ["production"], users: "production" };

/** Where a branch is tried, outside every path: no step may take its name. */
export const TRY = "try";

const STEP_NAME = /^[a-z][a-z0-9-]*$/;
// npm refuses a dist-tag it can read as a semver range.
const SEMVER_RANGE = /^v?(\d+|x)$/;

/** Whether a word can name a step: lowercase, and one npm takes as a tag. */
const isTagWord = (name: string) => STEP_NAME.test(name) && !SEMVER_RANGE.test(name);

const isStep = (step: unknown): step is ReleaseStep =>
  typeof step === "string" ||
  (typeof step === "object" &&
    step !== null &&
    "name" in step &&
    typeof step.name === "string" &&
    Object.keys(step).every((key) => ["name", "optional", "autoRelease", "quests"].includes(key)) &&
    (!("optional" in step) || typeof step.optional === "boolean") &&
    (!("autoRelease" in step) || typeof step.autoRelease === "boolean"));

const nameOf = (step: ReleaseStep) => (typeof step === "string" ? step : step.name);
const questsOf = (step: ReleaseStep) => (typeof step === "string" ? undefined : step.quests);
const isOptional = (step: ReleaseStep) => typeof step !== "string" && step.optional === true;
const isAutoRelease = (step: ReleaseStep) => typeof step !== "string" && step.autoRelease === true;

/** The names of a path's steps, in order. */
export const stepNames = (path: ReleasePath): Environment[] => path.map(nameOf);

/** Why a word cannot name a step, or null when it can. */
const nameProblem = (name: string) => {
  if (name === TRY) return `"${TRY}" is where a branch is tried: give the step another name`;
  if (name === "latest") {
    return '"latest" is the npm tag the last step publishes under: give the step another name';
  }
  return isTagWord(name)
    ? null
    : `"${name}" cannot name a step: take a lowercase word such as staging, [a-z][a-z0-9-]*`;
};

/** The flow a `releasePath` describes, or why it describes none. */
export const flowOfPath = (value: unknown): DeployFlow | string => {
  if (!Array.isArray(value) || !value.every(isStep)) {
    return 'it is a list of steps, such as ["<first>", "<where users are>"], each a name or { name: "<first>", optional: true }';
  }
  const steps: ReleasePath = value;
  const names = stepNames(steps);
  const [first, ...rest] = names;
  const last = steps.at(-1);
  if (first === undefined || last === undefined) return "it names at least one step";
  const problem = names.map(nameProblem).find((found) => found !== null);
  if (problem) return problem;
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice) return `${twice} is named twice`;
  if (isOptional(last)) return `${nameOf(last)} is the last step, where users are: never optional`;
  if (isAutoRelease(last)) {
    return `${nameOf(last)} is the last step, where users are: a person releases there, never autoRelease`;
  }
  const asking = steps.filter((step) => questsOf(step) !== undefined);
  const wrong = asking.find((step) => !isStepQuests(questsOf(step)));
  if (wrong) {
    return `the quests of ${nameOf(wrong)} are quests by name, from shiplane.config.ts, such as { "Tested": testedFor({ days: 2 }) }`;
  }
  const quests = Object.fromEntries(asking.map((step) => [nameOf(step), questsOf(step) ?? {}]));
  const optional = steps.filter(isOptional).map(nameOf);
  const autoRelease = steps.filter(isAutoRelease).map(nameOf);
  return {
    path: [first, ...rest],
    users: nameOf(last),
    ...(optional.length > 0 ? { optional } : {}),
    ...(autoRelease.length > 0 ? { autoRelease } : {}),
    ...(asking.length > 0 ? { quests } : {}),
  };
};

/** Why a module's own path does not fit the release's, or null when it does. */
export const ownPathProblem = (own: DeployFlow, release: DeployFlow): string | null => {
  if (own.quests) return "quests go on the steps of the release's own releasePath";
  if (own.autoRelease) return "autoRelease goes on the steps of the release's own releasePath";
  const unknown = own.path.find((name) => !release.path.includes(name));
  if (unknown) return `${unknown} is not a step of the release's: ${release.path.join(", ")}`;
  const order = own.path.map((name) => release.path.indexOf(name));
  if (order.some((at, index) => index > 0 && at < (order[index - 1] ?? 0))) {
    return `its steps keep the release's order: ${release.path.join(", ")}`;
  }
  return own.users === release.users ? null : `it ends at ${release.users}, where users are`;
};

/** A path on one line: `<first> (optional) → <next> → <last> (users)`. */
export const pathLine = ({ path, users, optional = [] }: DeployFlow) =>
  path
    .map((name) => {
      if (name === users) return `${name} (users)`;
      return optional.includes(name) ? `${name} (optional)` : name;
    })
    .join(" → ");
