import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { UnitView } from "./readUnits";
import type { TestVersion } from "./testVersions";
import { moveTo, requiredBefore } from "../domain/nextMove";
import { atStep } from "./atStep";
import { buildBeforeRelease } from "./buildBeforeRelease";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { readUnits } from "./readUnits";
import { fail, listed, paint } from "./say";
import { stepQuestsMet } from "./stepQuestsMet";
import { checkout, flowOf } from "./targets";
import { planTestVersions, tagTestVersions, writeVersions } from "./testVersions";

/** What a run releases on its own: the versions to tag, and the units it leaves as they are. */
export interface AutoRelease {
  versions: readonly TestVersion[];
  /** Units with nothing to ship to the step, each said. */
  left: ReadonlySet<string>;
}

/** Whether a run makes the versions it ships: on a runner, for units it names, where the path says so. */
export const autoReleases = (context: ReleaseContext, step: Environment, asked: boolean) =>
  context.options.ci && asked && (flowOf(context).autoRelease?.includes(step) ?? false);

/** Versions are made from what main holds now: an older run started again would bring old code back. */
export const onMain = async (context: ReleaseContext): Promise<boolean> => {
  const { sourceControl } = context.services;
  const [{ branch, head, originMain }, main] = await Promise.all([
    sourceControl.position(),
    sourceControl.defaultBranch(),
  ]);
  const said =
    branch !== main
      ? `a version is made from ${main} only: start the run there.`
      : head !== originMain
        ? `${main} moved since this run started: start a new one.`
        : (await sourceControl.isClean())
          ? null
          : "the checkout has uncommitted changes: commit what the install generates.";
  if (said) fail(context, "No version made", said);
  return said === null;
};

/** Why a unit has nothing to ship to `step`, or null when it has. */
const whyLeft = ({ next, finishing, own, flow }: UnitView, step: Environment): string | null => {
  if (next === null) return "nothing new to release";
  if (finishing) return `${next} is merged already: it only goes to ${flow.users ?? "its users"}`;
  return own.includes(step) ? `${step} runs this code already` : null;
};

/**
 * The next test version of each unit named, on the commit checked out, once all it needs is met.
 * Null when one may not go, said: nothing is tagged then. It writes nothing.
 */
export const planAutoRelease = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
): Promise<AutoRelease | null> => {
  if (!(await onMain(context))) return null;
  const view = await readUnits(context);
  if (view === null) return null;
  const units = view.units.filter(({ unit }) => names.includes(unit));
  const never = units.filter(({ flow }) => !flow.path.includes(step));
  if (never.length > 0) {
    fail(
      context,
      "No version made",
      `${listed(never.map(({ unit }) => unit))} never ${never.length === 1 ? "goes" : "go"} to ${step}.`,
    );
    return null;
  }
  const left = new Set<string>();
  for (const unit of units) {
    const why = whyLeft(unit, step);
    if (why === null) continue;
    left.add(unit.unit);
    context.output.line(`  ${paint("dim", "·")} ${unit.unit}  ${paint("dim", why)}`);
  }
  const going = units.filter(({ unit }) => !left.has(unit));
  if (going.length === 0) return { versions: [], left };
  const required = view.flow.path.filter((name) =>
    going.some((unit) => requiredBefore(unit, step).includes(name)),
  );
  if (required.length > 0) {
    const verb = required.length === 1 ? "is" : "are";
    fail(context, `Can't go to ${step} yet`, `${listed(required)} ${verb} required first.`);
    return null;
  }
  // Naming the destination of the run is the person's consent; what it goes past is still said.
  const { skips } = moveTo(going, view.flow, step);
  if (skips.length > 0) {
    context.output.line(`  ${paint("yellow", "!")} Skips ${listed(skips)}: never tested there`);
  }
  if (!(await stepQuestsMet(context, going, step))) return null;
  const { commit } = await checkout(context);
  const planned = going.map(({ source, next }) => ({
    unit: source,
    next: next ?? source.version,
    commit,
  }));
  return { versions: await planTestVersions(context, step, planned), left };
};

/** Each unit's build, run at the version it ships; null, said, when one fails. */
const built = async (context: ReleaseContext, versions: readonly TestVersion[]) => {
  const names = new Set(versions.map(({ unit }) => unit.name));
  const units = context.release.units.filter(({ name }) => names.has(name));
  const putBack = writeVersions(context, units);
  const done = await buildBeforeRelease(context, units).finally(putBack);
  if (done === null || (await context.services.sourceControl.isClean())) return done;
  fail(
    context,
    "The build changed files your repository tracks",
    "nothing was tagged. Commit what it generates, or stop tracking it.",
  );
  return null;
};

/**
 * Tags what was planned, once the env of each unit is there and its build passes: whatever fails
 * leaves no tag. What the ship need not do again; null when it stops.
 */
export const tagAutoRelease = async (
  context: ReleaseContext,
  step: Environment,
  versions: readonly TestVersion[],
): Promise<{ built: ReadonlySet<string>; envChecked: ReadonlySet<string> } | null> => {
  const named = new Map(versions.map(({ unit, version }) => [unit.name, version]));
  const at = atStep(context, step, named);
  const units = at.release.units.filter(({ name }) => named.has(name));
  if (!(await checkEnvBeforeDeploy(at, { environment: step, units }))) return null;
  const done = await built(at, versions);
  if (done === null || !(await tagTestVersions(context, versions))) return null;
  return { built: done, envChecked: new Set(named.keys()) };
};
