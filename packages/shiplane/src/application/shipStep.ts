import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { Planned } from "./testVersions";
import type { StartedRun } from "./watchRuns";
import { reachesUsers } from "../domain/environment";
import { TRY } from "../domain/releasePath";
import { atStep } from "./atStep";
import { autoReleases, planAutoRelease, tagAutoRelease } from "./autoRelease";
import { planShips } from "./planShips";
import { tagOf } from "./readUnits";
import { planReleasePr, releasePrFromRun } from "./releasePrFromRun";
import { planUsersRelease, releasedHere, tagUsersRelease } from "./releaseToUsers";
import { fail, listed } from "./say";
import { shipTo } from "./ship";
import { writeWarning } from "./shipSteps";
import { flowOf } from "./targets";
import { planTestVersions, tagTestVersions, versionsHere } from "./testVersions";
import { tryBranch } from "./tryBranch";

/**
 * Ships units to a step before the last one, each at its next test version from its commit: tagged
 * and pushed first, then recorded, then shipped. Their changesets stay pending.
 */
export const shipTest = async (
  context: ReleaseContext,
  step: Environment,
  {
    units,
    via,
    held,
  }: {
    units: readonly (Planned & { commit: string })[];
    via?: DeployPath;
    held?: StartedRun[];
  },
): Promise<boolean> => {
  const versions = await planTestVersions(context, step, units);
  if (!(await tagTestVersions(context, versions))) return false;
  const named = new Map(versions.map(({ unit, version }) => [unit.name, version]));
  return shipTo(atStep(context, step, named), step, { scope: new Set(named.keys()), via, held });
};

/** What the commit checked out is tagged for at a step: null, said, when it has no tag there. */
const taggedHere = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
): Promise<{ at: ReleaseContext; scope?: ReadonlySet<string> } | null> => {
  if (reachesUsers(flowOf(context), step)) {
    return { at: atStep(context, step), ...(names.length > 0 ? { scope: new Set(names) } : {}) };
  }
  const versions = await versionsHere(context, step, names);
  const missing = names.filter((name) => !versions.has(name));
  if (versions.size > 0 && missing.length === 0) {
    return { at: atStep(context, step, versions), scope: new Set(versions.keys()) };
  }
  fail(
    context,
    "No version to ship",
    `this commit has no ${step} tag${missing.length > 0 ? ` for ${listed(missing)}` : ""}.`,
    ["shiplane"],
  );
  return null;
};

/** The units a run names, and whether the person named them or its destination stands for them. */
interface Named {
  names: readonly string[];
  /** Named by the person: only then may a run release on its own. */
  asked?: boolean;
}

/** The names no tag holds on the commit checked out, when the run may make their versions. */
const toRelease = async (
  context: ReleaseContext,
  step: Environment,
  { names, asked = false }: Named,
) => {
  if (!autoReleases(context, step, asked)) return [];
  const tagged = reachesUsers(flowOf(context), step)
    ? await releasedHere(context, names)
    : await versionsHere(context, step, names);
  return names.filter((name) => !tagged.has(name));
};

/** What a run made before it ships: the units left with nothing to ship, and what is done already. */
interface Made {
  /** The release as main holds it now: a release PR may have moved the versions. */
  context: ReleaseContext;
  left: ReadonlySet<string>;
  done: Awaited<ReturnType<typeof tagAutoRelease>>;
}

/** Makes the versions `missing` a tag at `step`: null, said, when it stops. */
const makeVersions = async (
  given: ReleaseContext,
  step: Environment,
  missing: readonly string[],
): Promise<Made | null> => {
  if (reachesUsers(flowOf(given), step)) {
    const context = await releasePrFromRun(given, step, missing);
    if (context === null) return null;
    const plan = await planUsersRelease(context, step, missing);
    if (plan === null) return null;
    const left = new Set(missing.filter((name) => !plan.going.includes(name)));
    if (plan.going.length === 0) return { context, left, done: null };
    const done = await tagUsersRelease(context, step, plan);
    return done && { context, left, done };
  }
  const plan = await planAutoRelease(given, step, missing);
  if (plan === null) return null;
  const { left, versions } = plan;
  if (versions.length === 0) return { context: given, left, done: null };
  const done = await tagAutoRelease(given, step, versions);
  return done && { context: given, left, done };
};

/**
 * `shiplane ship --channel <provider>/<step>`, as a runner runs it: what the commit checked out is
 * tagged for. The last step ships the released versions, any other its test versions. On a step
 * with `autoRelease`, a unit the run names and no tag does gets its version and tag first: on the
 * last step, through a release PR the run opens and merges.
 */
export const shipTagged = async (
  given: ReleaseContext,
  step: Environment,
  { names, asked, via }: Named & { via?: DeployPath },
): Promise<boolean> => {
  if (step === TRY) return tryBranch(given, { units: names });
  const missing = await toRelease(given, step, { names, asked });
  let context = given;
  let going = names;
  let done: Awaited<ReturnType<typeof tagAutoRelease>> = null;
  if (missing.length > 0) {
    const made = await makeVersions(given, step, missing);
    if (made === null) return false;
    ({ context, done } = made);
    going = names.filter((name) => !made.left.has(name));
    if (going.length === 0) {
      writeWarning(context, "Nothing shipped", [
        `${listed(names)} had nothing ready for ${step}: the log says why.`,
      ]);
      return true;
    }
  }
  const tagged = await taggedHere(context, step, going);
  if (!tagged) return false;
  const { at, scope } = tagged;
  return shipTo(at, step, { via, ...(scope ? { scope } : {}), ...(done ?? {}) });
};

/** What a dry run to users shows: each release PR and tag this run would make, then the ships. */
const rehearseUsers = async (
  context: ReleaseContext,
  step: Environment,
  { names, missing }: { names: readonly string[]; missing: readonly string[] },
): Promise<boolean> => {
  const waiting = await planReleasePr(context, step, missing);
  if (waiting === null) return false;
  const versions = new Map(waiting.map(({ unit, next, source }) => [unit, next ?? source.version]));
  const merged = missing.filter((name) => !versions.has(name));
  const plan = await planUsersRelease(context, step, merged);
  if (plan === null) return false;
  const units = new Set(
    names.filter((name) => !merged.includes(name) || plan.going.includes(name)),
  );
  if (units.size === 0) return true;
  versions.forEach((version, name) =>
    context.output.line(
      `  ${tagOf(context, name, version)} would get its release PR, merged by this run, then its tag, then ship to ${step}`,
    ),
  );
  plan.tags
    .filter(({ needsTag }) => needsTag)
    .forEach(({ tag }) => context.output.line(`  ${tag} would be tagged, then ship to ${step}`));
  await planShips(atStep(context, step, versions), step, { units, planned: true });
  return true;
};

/** What a dry run to a step before users shows: each test version it would make, then the ships. */
const rehearseTest = async (
  context: ReleaseContext,
  step: Environment,
  { names, missing }: { names: readonly string[]; missing: readonly string[] },
): Promise<boolean> => {
  const plan = await planAutoRelease(context, step, missing);
  if (plan === null) return false;
  const versions = new Map([
    ...(await versionsHere(context, step, names)),
    ...plan.versions.map(({ unit, version }) => [unit.name, version] as const),
  ]);
  if (versions.size === 0) return true;
  plan.versions.forEach(({ tag }) => context.output.line(`  ${tag} would ship to ${step}`));
  const units = new Set(versions.keys());
  await planShips(atStep(context, step, versions), step, { units, planned: true });
  return true;
};

/** The same with `--dry-run`: every command it would run, none run. */
export const planTagged = async (
  context: ReleaseContext,
  step: Environment,
  { names, asked }: Named,
): Promise<boolean> => {
  if (step === TRY) return tryBranch(context, { units: names, dryRun: true });
  const missing = await toRelease(context, step, { names, asked });
  if (missing.length > 0) {
    const rehearse = reachesUsers(flowOf(context), step) ? rehearseUsers : rehearseTest;
    return rehearse(context, step, { names, missing });
  }
  const tagged = await taggedHere(context, step, names);
  if (!tagged) return false;
  await planShips(tagged.at, step, tagged.scope ? { units: tagged.scope } : {});
  return true;
};
