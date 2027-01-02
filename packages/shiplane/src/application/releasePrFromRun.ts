import type { Environment } from "../domain/environment";
import type { OpenPr } from "../domain/releasePr";
import type { ReleaseContext } from "./context";
import type { Prepared } from "./prepareRelease";
import type { UnitView } from "./readUnits";
import { mergesReleasePr } from "../domain/environment";
import { RELEASE_BRANCH_PREFIX } from "../domain/releasePr";
import { atStep } from "./atStep";
import { onMain } from "./autoRelease";
import { buildBeforeRelease } from "./buildBeforeRelease";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { openReleasePr } from "./openReleasePr";
import { prepareRelease } from "./prepareRelease";
import { readUnits } from "./readUnits";
import { fail, listed, paint } from "./say";
import { stepQuestsMet } from "./stepQuestsMet";
import { pullDefault } from "./steps";
import { missingTags } from "./tagRelease";
import { waitForMerge } from "./waitForMerge";

/** How long a run waits for the host to allow the merge: a runner's minutes may cost money. */
const MERGE_MINUTES = 10;

/** The units named whose next version no release PR brought yet, in release order. */
const unreleased = async (
  context: ReleaseContext,
  names: readonly string[],
): Promise<UnitView[] | null> => {
  const [view, missing] = await Promise.all([readUnits(context), missingTags(context)]);
  if (view === null) return null;
  // A first version goes as it stands, and one that merged only waits for its tag.
  const settled = new Set(missing.map(({ app }) => app));
  return view.units.filter(
    ({ unit, next, finishing }) =>
      names.includes(unit) && next !== null && !finishing && !settled.has(unit),
  );
};

/**
 * The units a run must version before users can get them, once every step before ran their code and
 * the quests are met. Null when one may not go, said. It writes nothing.
 */
export const planReleasePr = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
): Promise<UnitView[] | null> => {
  const { appFlow, flow } = context.release;
  if (!mergesReleasePr(appFlow, flow.approval)) return [];
  if (!(await onMain(context))) return null;
  const units = await unreleased(context, names);
  if (units === null || units.length === 0) return units;
  const { codeHost } = context.services;
  const open = await codeHost.openPrsFrom(RELEASE_BRANCH_PREFIX);
  if (open.length > 0) {
    fail(
      context,
      "A release PR is open already",
      `${listed(open.map(({ number }) => `#${number}`))}: merge or close it, then start the run again.`,
    );
    return null;
  }
  return (await stepQuestsMet(context, units, step)) ? units : null;
};

/** Whether the env is there, the build passes, and the checkout holds only what is committed. */
const readyToWrite = async (context: ReleaseContext, step: Environment, names: Set<string>) => {
  const units = context.release.units.filter(({ name }) => names.has(name));
  if (!(await checkEnvBeforeDeploy(context, { environment: step, units }))) return false;
  if ((await buildBeforeRelease(context, units)) === null) return false;
  // The release PR commits every change, and nobody reads it before it merges.
  const changed = await context.services.sourceControl.changedFiles();
  if (changed.length === 0) return true;
  fail(
    context,
    "Files not committed",
    `the release PR would take ${listed(changed.slice(0, 5))}${changed.length > 5 ? " and more" : ""} to main. Commit or ignore what the install and the build write.`,
  );
  return false;
};

/** Merges the release PR as soon as the host allows it: false, said, when it does not. */
const mergeRelease = async (context: ReleaseContext, pr: OpenPr) => {
  const outcome = await waitForMerge(context, pr, { minutes: MERGE_MINUTES });
  if (outcome === "merged") {
    context.progress.say("happy", `${paint("green", "✓")} Release PR #${pr.number} merged`);
    return true;
  }
  fail(
    context,
    `Release PR #${pr.number} did not merge`,
    outcome === "closed"
      ? "it was closed: nothing shipped."
      : "it is still open, and nothing shipped. Merge it, then start the run again.",
  );
  return false;
};

/** Whether the release PR moves only units the run names: said when it would move another. */
const movesOnlyNamed = (
  context: ReleaseContext,
  { bumps, scope }: Prepared,
  asked: readonly string[],
) => {
  const along = bumps.map(({ app }) => app).filter((app) => !asked.includes(app));
  if (along.length === 0) return true;
  const [gets, them] = along.length === 1 ? ["gets", "it"] : ["get", "them"];
  fail(
    context,
    "Another unit would move too",
    `${listed(along)} ${gets} a version with ${listed([...scope])}: name ${them} too, or a person runs:`,
    ["pnpm shiplane promote"],
  );
  return false;
};

/** The step as this run releases to it: nobody is asked. */
const releasingAlone = (context: ReleaseContext, step: Environment) =>
  atStep({ ...context, options: { ...context.options, agreed: true } }, step);

/** Whether the release PR a run would open passes its last check: what stops it stops a dry run too. */
export const rehearseReleasePr = async (
  context: ReleaseContext,
  step: Environment,
  { units, asked }: { units: readonly UnitView[]; asked: readonly string[] },
): Promise<boolean> => {
  if (units.length === 0) return true;
  const names = new Set(units.map(({ unit }) => unit));
  return movesOnlyNamed(context, await prepareRelease(releasingAlone(context, step), names), asked);
};

/**
 * Opens the release PR of the units a run names, and merges it: starting the run is the person's
 * yes. The release as main holds it then, unchanged when no unit needed a PR; null, said, when it
 * stops.
 */
export const releasePrFromRun = async (
  context: ReleaseContext,
  step: Environment,
  asked: readonly string[],
): Promise<ReleaseContext | null> => {
  const units = await planReleasePr(context, step, asked);
  if (units === null) return null;
  if (units.length === 0) return context;
  const names = new Set(units.map(({ unit }) => unit));
  const alone = releasingAlone(context, step);
  if (!(await readyToWrite(alone, step, names))) return null;
  const prepared = await prepareRelease(alone, names);
  // What they use waits for another destination: changesets would find nothing to version.
  if (prepared.bumps.length === 0 && prepared.packages === 0) return context;
  if (!movesOnlyNamed(context, prepared, asked)) return null;
  const [pr] = (await openReleasePr(alone, prepared)) ?? [];
  return pr && (await mergeRelease(alone, pr)) ? pullDefault(context) : null;
};
