import type { DeployFlow, Environment } from "./environment";
import type { ReleasePathPresetName } from "./releasePathPresets";
import type { StepQuests } from "./stepQuests";
import { RELEASE_PATH_PRESET_NAMES, RELEASE_PATH_PRESETS } from "./releasePathPresets";
import { isStepQuests } from "./stepQuests";

/**
 * One step of a release path: its name when the step is required, or `{ name, optional: true }` for
 * temporary test versions, never promoted. Its `quests` are asked before a version goes there. With
 * `autoRelease`, a run of the ship workflow naming units releases to it with nobody to ask.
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

const isMap = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPresetName = (value: unknown): value is ReleasePathPresetName =>
  typeof value === "string" && Object.hasOwn(RELEASE_PATH_PRESETS, value);

/** The steps of a preset once its changes are made, or why they cannot be. */
const stepsOfPreset = (written: Record<string, unknown>): unknown[] | string => {
  const { preset, steps: changes = {}, ...others } = written;
  const [other] = Object.keys(others);
  if (other !== undefined) return `a preset takes preset and steps, not ${other}`;
  if (!isPresetName(preset)) {
    return `${JSON.stringify(preset ?? "")} is no preset: it is a list of steps, or one of these. ${presetLines().join("; ")}`;
  }
  if (!isMap(changes)) {
    return "the steps of a preset are its changes by step, such as { <step>: { autoRelease: false } }";
  }
  const base: ReleasePath = RELEASE_PATH_PRESETS[preset];
  const names = stepNames(base);
  for (const [name, change] of Object.entries(changes)) {
    if (!names.includes(name)) {
      return `${name} is not a step of "${preset}": ${names.join(", ")}. For steps of your own, write the list`;
    }
    if (change !== false && (!isMap(change) || "name" in change || !isStep({ name, ...change }))) {
      return `${name} takes false to leave it out, or optional, autoRelease (true or false) and quests`;
    }
  }
  return base.flatMap((step) => {
    const change = changes[nameOf(step)];
    if (change === false) return [];
    return [isMap(change) && typeof step !== "string" ? { ...step, ...change } : step];
  });
};

/** The flow of a release's own `releasePath`: its steps, a preset's name, or a preset with changes. */
export const flowOfRelease = (value: unknown): DeployFlow | string => {
  if (typeof value !== "string" && !isMap(value)) return flowOfPath(value);
  const steps = stepsOfPreset(typeof value === "string" ? { preset: value } : value);
  return typeof steps === "string" ? steps : flowOfPath(steps);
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

/** Each preset and the path it stands for, as a person reads it. */
export const presetLines = () =>
  RELEASE_PATH_PRESET_NAMES.map((name) => {
    const flow = flowOfPath(RELEASE_PATH_PRESETS[name]);
    return typeof flow === "string" ? name : `${name} is ${pathLine(flow)}`;
  });
