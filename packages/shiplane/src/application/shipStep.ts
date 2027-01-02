import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { Promotion } from "./promote";
import type { PathView, UnitView } from "./readUnits";
import type { Planned } from "./testVersions";
import type { StartedRun } from "./watchRuns";
import { destinationOf } from "../domain/deploys";
import { getsTheTag } from "../domain/environment";
import { namedVersion } from "../domain/namedVersion";
import { readyFor } from "../domain/nextMove";
import { TRY } from "../domain/releasePath";
import { atStep } from "./atStep";
import { autoReleases, planAutoRelease, tagAutoRelease } from "./autoRelease";
import { namesAllNeeded, neededBy } from "./neededUnits";
import { planShips } from "./planShips";
import { atPromotion, isNext, namedPromotions, sayGoesBack, shipPromotions } from "./promote";
import { readUnits, tagOf } from "./readUnits";
import { planReleasePr, rehearseReleasePr, releasePrFromRun } from "./releasePrFromRun";
import { planUsersRelease, releasedHere, tagUsersRelease } from "./releaseToUsers";
import { fail, listed, paint } from "./say";
import { readDeploys } from "./settleDeploys";
import { shipTo } from "./ship";
import { writeWarning } from "./shipSteps";
import { stepQuestsMet } from "./stepQuestsMet";
import { checkout, flowOf, moduleOf, unitPath } from "./targets";
import { planTestVersions, tagTestVersions, versionsHere } from "./testVersions";
import { tryBranch } from "./tryBranch";
import { withLinked } from "./withLinked";

/**
 * Ships units to an optional step, each at its next test version from its commit: tagged and pushed
 * first, then recorded, then shipped. Their changesets stay pending.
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

/** How a unit gets to a step: at a test version, with a tag that is there, or released there. */
const goesBy = (context: ReleaseContext, name: string, step: Environment) => {
  const unit = context.release.units.find((entry) => entry.name === name);
  const flow = unit ? unitPath(context, unit) : flowOf(context);
  if (flow.optional?.includes(step)) return "test";
  return getsTheTag(flow, step) ? "promote" : "release";
};

const isTest = (context: ReleaseContext, step: Environment) =>
  flowOf(context).optional?.includes(step) ?? false;

/** How to get the tag a run did not find: the units to name where it may make one, else who makes it. */
const howToTag = (context: ReleaseContext, step: Environment) => {
  if (!context.options.ci) return "";
  return flowOf(context).autoRelease?.includes(step)
    ? " Name the units to release, and this run makes their versions."
    : ` This run only ships a tag that exists: make it from your machine, or give ${step} autoRelease: true in releasePath to let a run make it.`;
};

/**
 * What the commit checked out is tagged for at a step: null, said, when it has no tag there. What
 * this run `made` has its tag, wherever main is; the last step knows what users have already.
 */
const taggedHere = async (
  context: ReleaseContext,
  step: Environment,
  { names, made }: { names: readonly string[]; made: boolean },
): Promise<{ at: ReleaseContext; scope?: ReadonlySet<string> } | null> => {
  const flow = flowOf(context);
  if (made || flow.path.at(-1) === step) {
    return { at: atStep(context, step), ...(names.length > 0 ? { scope: new Set(names) } : {}) };
  }
  const versions = isTest(context, step)
    ? await versionsHere(context, step, names)
    : await versionsReleasedHere(context, names);
  const missing = names.filter((name) => !versions.has(name));
  if (versions.size > 0 && missing.length === 0) {
    return { at: atStep(context, step, versions), scope: new Set(versions.keys()) };
  }
  fail(
    context,
    "No version to ship",
    `this commit has no ${step} tag${missing.length > 0 ? ` for ${listed(missing)}` : ""}.${howToTag(context, step)}`,
    ["shiplane"],
  );
  return null;
};

/** The released version of each unit tagged on the commit checked out: every unit when none is named. */
const versionsReleasedHere = async (context: ReleaseContext, names: readonly string[]) => {
  const { units } = context.release;
  const here = await releasedHere(
    context,
    names.length > 0 ? names : units.map(({ name }) => name),
  );
  return new Map(
    units.filter(({ name }) => here.has(name)).map(({ name, version }) => [name, version]),
  );
};

/** The units a run names, and whether the person named them or its destination stands for them. */
interface Named {
  names: readonly string[];
  /** Named by the person: only then may a run release on its own. */
  asked?: boolean;
  /** Everything the run names, when `names` is only the part that goes the same way. */
  all?: readonly string[];
}

/** The names no tag holds on the commit checked out, when the run may make their versions. */
const toRelease = async (
  context: ReleaseContext,
  step: Environment,
  { names, asked = false }: Named,
) => {
  if (!autoReleases(context, step, asked)) return [];
  const tagged = isTest(context, step)
    ? await versionsHere(context, step, names)
    : await releasedHere(context, names);
  return names.filter((name) => !tagged.has(name));
};

/** What a run made before it ships: the units left with nothing to ship, and what is done already. */
interface Made {
  /** The release as main holds it now: a release PR may have moved the versions. */
  context: ReleaseContext;
  left: ReadonlySet<string>;
  /** Linked units nobody named that ship with them; one that deploys nowhere is only tagged. */
  along?: readonly string[];
  done: Awaited<ReturnType<typeof tagAutoRelease>>;
}

/** The units a run makes versions of: those named, then the linked ones it can release with them. */
const wholeRelease = async (
  context: ReleaseContext,
  step: Environment,
  missing: readonly string[],
) => {
  const view = await readUnits(context);
  return view && withLinked(context, view, { names: missing, step });
};

/** The units of `whole` nobody named that something deploys. */
const shipsAlong = (context: ReleaseContext, whole: readonly string[], names: readonly string[]) =>
  context.release.units
    .filter((unit) => whole.includes(unit.name) && !names.includes(unit.name))
    .filter((unit) => moduleOf(context, unit)?.releaseOnly !== true)
    .map(({ name }) => name);

/** Makes the versions `missing` a tag at `step`: null, said, when it stops. */
const makeVersions = async (
  given: ReleaseContext,
  step: Environment,
  { names, missing }: { names: readonly string[]; missing: readonly string[] },
): Promise<Made | null> => {
  if (!isTest(given, step)) {
    const whole = await wholeRelease(given, step, missing);
    if (whole === null) return null;
    const context = await releasePrFromRun(given, step, whole);
    if (context === null) return null;
    const plan = await planUsersRelease(context, step, whole);
    if (plan === null) return null;
    const left = new Set(missing.filter((name) => !plan.going.includes(name)));
    if (plan.going.length === 0) return { context, left, done: null };
    const done = await tagUsersRelease(context, step, plan);
    return done && { context, left, along: shipsAlong(context, plan.going, names), done };
  }
  const plan = await planAutoRelease(given, step, missing);
  if (plan === null) return null;
  const { left, versions } = plan;
  if (versions.length === 0) return { context: given, left, done: null };
  const done = await tagAutoRelease(given, step, versions);
  return done && { context: given, left, done };
};

/** The version of each unit a machine asked this run to ship, on the commit checked out. */
const dispatchedHere = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
) => {
  const units = context.release.units.filter(({ name }) => names.includes(name));
  const { commit } = await checkout(context);
  const deploys = await readDeploys(context, [
    ...new Set(units.map((unit) => destinationOf(moduleOf(context, unit)?.provider ?? "", step))),
  ]);
  const found = new Map<string, string>();
  for (const { saved } of deploys) {
    if (saved?.status !== "in-progress" || saved.details?.via !== "ci") continue;
    const { unit, version } = saved.details;
    if (!names.includes(unit) || found.has(unit)) continue;
    if ((await context.services.sourceControl.tagCommit(saved.ref)) === commit)
      found.set(unit, version);
  }
  return found;
};

/** The tags ready for a step that the units going there use, and that this run can ship: each said. */
const readyAlong = async (
  context: ReleaseContext,
  view: PathView,
  {
    units,
    step,
    names,
  }: { units: readonly UnitView[]; step: Environment; names: readonly string[] },
): Promise<Promotion[]> => {
  const providerOf = ({ source }: UnitView) => moduleOf(context, source)?.provider;
  const here = new Set(units.map(providerOf));
  const named = new Set(names.map((name) => namedVersion(name).unit));
  const needed = (await neededBy(context, view, { units, step })).filter(
    ({ unit }) => readyFor(unit, step) && !named.has(unit.unit) && here.has(providerOf(unit)),
  );
  needed.forEach(({ unit, version, by }) =>
    context.output.line(
      `  ${paint("yellow", "+")} ${unit.unit} ${version} goes too: ${listed(by)} ${by.length === 1 ? "uses" : "use"} it`,
    ),
  );
  return needed.map(({ unit, version }) => ({ view: unit, version, step }));
};

/**
 * The tags a run takes to a step they were not made at: the ones a machine asked for, the ones
 * named, else what is ready where the step has `autoRelease`, else what this commit is tagged for.
 * Null, said, when one may not go.
 */
const promotionsOf = async (
  context: ReleaseContext,
  step: Environment,
  { names, asked = false, all = names }: Named,
) => {
  const asks = names.map(namedVersion);
  const units = asks.map(({ unit }) => unit);
  const view = await readUnits(context);
  if (view === null) return null;
  const [dispatched, here] = await Promise.all([
    dispatchedHere(context, step, units),
    releasedHere(context, units),
  ]);
  // A person at a terminal still types its name; a run on its own needs the config to say so.
  const takesReady = !context.options.ci || autoReleases(context, step, asked);
  const found = asks.flatMap(({ unit, version }) => {
    const known = version ?? dispatched.get(unit);
    if (known) return [`${unit}@${known}`];
    const current = context.release.units.find(({ name }) => name === unit)?.version;
    if (takesReady) return [unit];
    return here.has(unit) && current ? [`${unit}@${current}`] : [];
  });
  if (found.length === 0) {
    fail(
      context,
      "No version to ship",
      `this commit has no released version of ${listed(units)}. Give ${step} autoRelease: true to let a run promote what is ready, or run:`,
      ["pnpm shiplane promote"],
    );
    return null;
  }
  const promotions = await namedPromotions(context, view, { names: found, to: step });
  if (promotions === null) return null;
  sayGoesBack(context, promotions);
  // A person already went past the quests of what a machine asked for.
  const asking = promotions.filter(({ view: { unit } }) => !dispatched.has(unit));
  const next = asking.filter(isNext).map((promotion) => promotion.view);
  const along = context.options.only
    ? []
    : await readyAlong(context, view, { units: next, step, names: all });
  const named = [...all, ...along.map((promotion) => promotion.view.unit)];
  if (!(await namesAllNeeded(context, view, { units: next, step, names: named }))) return null;
  const views = [...asking, ...along].map(({ view: unit, version }) => ({
    ...unit,
    ready: [{ version, from: unit.ready.find(({ to }) => to === step)?.from ?? step, to: step }],
  }));
  return (await stepQuestsMet(context, views, step)) ? [...promotions, ...along] : null;
};

/** Ships tags made at an earlier step, or shows it with `dryRun`. */
const promoteTagged = async (
  context: ReleaseContext,
  step: Environment,
  { via, dryRun = false, ...named }: Named & { via?: DeployPath; dryRun?: boolean },
): Promise<boolean> => {
  const promotions = await promotionsOf(context, step, named);
  if (promotions === null) return false;
  if (promotions.length === 0) {
    writeWarning(context, "Nothing shipped", [
      `${step} has every version the step before it ran successfully.`,
    ]);
    return true;
  }
  if (!dryRun) return shipPromotions(context, step, { promotions, via });
  for (const { view, version } of promotions) {
    const tag = tagOf(context, view.unit, version);
    context.output.line(`  ${paint("green", "→")} ${tag} would ship to ${step}`);
  }
  const units = new Set(promotions.map(({ view }) => view.unit));
  await planShips(atPromotion(context, step, promotions), step, { units });
  return true;
};

/** The names a run promotes, and those it releases or tests, each in the order given. */
const splitNames = (context: ReleaseContext, step: Environment, names: readonly string[]) => {
  const promotes = (name: string) => {
    const { unit, version } = namedVersion(name);
    return version !== undefined || goesBy(context, unit, step) === "promote";
  };
  return {
    promoted: names.filter(promotes),
    others: names.filter((name) => !promotes(name)),
  };
};

/**
 * `shiplane ship --channel <provider>/<step>`, as a runner runs it: what the commit checked out is
 * tagged for. An optional step ships test versions, any other the released ones. On a step with
 * `autoRelease`, a unit the run names needs no tag here: the first required step makes its version,
 * through a release PR the run opens and merges, and each later one takes the tag that is ready.
 */
export const shipTagged = async (
  given: ReleaseContext,
  step: Environment,
  { names: all, asked, via }: Named & { via?: DeployPath },
): Promise<boolean> => {
  if (step === TRY) return tryBranch(given, { units: all });
  const { promoted, others: names } = splitNames(given, step, all);
  if (promoted.length > 0) {
    if (!(await promoteTagged(given, step, { names: promoted, all, asked, via }))) return false;
    if (names.length === 0) return true;
  }
  const missing = await toRelease(given, step, { names, asked });
  let context = given;
  let going = names;
  let done: Awaited<ReturnType<typeof tagAutoRelease>> = null;
  if (missing.length > 0) {
    const made = await makeVersions(given, step, { names: all, missing });
    if (made === null) return false;
    ({ context, done } = made);
    going = [...names.filter((name) => !made.left.has(name)), ...(made.along ?? [])];
    if (going.length === 0) {
      writeWarning(context, "Nothing shipped", [`${listed(names)} had nothing ready for ${step}.`]);
      return true;
    }
  }
  const tagged = await taggedHere(context, step, {
    names: going,
    made: done !== null && !isTest(context, step),
  });
  if (!tagged) return false;
  const { at, scope } = tagged;
  return shipTo(at, step, { via, ...(scope ? { scope } : {}), ...(done ?? {}) });
};

/** What a dry run where versions are made shows: each release PR and tag this run would make, then the ships. */
const rehearseUsers = async (
  context: ReleaseContext,
  step: Environment,
  { names, missing }: { names: readonly string[]; missing: readonly string[] },
): Promise<boolean> => {
  const whole = await wholeRelease(context, step, missing);
  if (whole === null) return false;
  const waiting = await planReleasePr(context, step, whole);
  if (waiting === null) return false;
  if (!(await rehearseReleasePr(context, step, { units: waiting, asked: whole }))) return false;
  const versions = new Map(waiting.map(({ unit, next, source }) => [unit, next ?? source.version]));
  const merged = whole.filter((name) => !versions.has(name));
  const plan = await planUsersRelease(context, step, merged);
  if (plan === null) return false;
  const units = new Set(
    [...names, ...shipsAlong(context, whole, names)].filter(
      (name) => !merged.includes(name) || plan.going.includes(name),
    ),
  );
  if (units.size === 0) return true;
  const deploys = new Set(shipsAlong(context, whole, []));
  const shipsTo = (name: string) => (deploys.has(name) ? `, then ship to ${step}` : "");
  versions.forEach((version, name) =>
    context.output.line(
      `  ${tagOf(context, name, version)} would get its release PR, merged by this run, then its tag${shipsTo(name)}`,
    ),
  );
  plan.tags
    .filter(({ needsTag }) => needsTag)
    .forEach(({ app, tag }) => context.output.line(`  ${tag} would be tagged${shipsTo(app)}`));
  await planShips(atStep(context, step, versions), step, { units, planned: true });
  return true;
};

/** What a dry run to an optional step shows: each test version it would make, then the ships. */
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
  { names: all, asked }: Named,
): Promise<boolean> => {
  if (step === TRY) return tryBranch(context, { units: all, dryRun: true });
  const { promoted, others: names } = splitNames(context, step, all);
  if (promoted.length > 0) {
    if (!(await promoteTagged(context, step, { names: promoted, all, asked, dryRun: true })))
      return false;
    if (names.length === 0) return true;
  }
  const missing = await toRelease(context, step, { names, asked });
  if (missing.length > 0) {
    const rehearse = isTest(context, step) ? rehearseTest : rehearseUsers;
    return rehearse(context, step, { names, missing });
  }
  const tagged = await taggedHere(context, step, { names, made: false });
  if (!tagged) return false;
  await planShips(tagged.at, step, tagged.scope ? { units: tagged.scope } : {});
  return true;
};
