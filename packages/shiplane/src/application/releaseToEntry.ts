import type { DeployPath } from "../domain/deploys";
import type { OpenPr, ReleaseStep } from "../domain/releasePr";
import type { ReleaseTag } from "../domain/tags";
import type { ReleaseContext } from "./context";
import type { TestRelease } from "./prepareRelease";
import type { StartedRun } from "./watchRuns";
import { nextStep, RELEASE_BRANCH_PREFIX } from "../domain/releasePr";
import { plural } from "../domain/words";
import { buildBeforeRelease, unitsThatBuild } from "./buildBeforeRelease";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { mayVersion, openReleasePr, printSummary } from "./openReleasePr";
import { settleReleasePrs } from "./outOfDate";
import { pickScope } from "./pickScope";
import { prepareRelease } from "./prepareRelease";
import { readScope } from "./readScope";
import { preflight } from "./requirements";
import { runtimeMeetsRanges } from "./runtimeVersions";
import { hostLabel, listed, paint } from "./say";
import { shipTo } from "./ship";
import { pullDefault } from "./steps";
import { missingTags, tagRelease } from "./tagRelease";
import { destination, entry } from "./targets";
import { waitForMerge } from "./waitForMerge";

/** The release PRs a run waits on, with the context read once they were settled. */
interface Picked {
  context: ReleaseContext;
  prs: OpenPr[];
}

/** What a run goes through once what to release is picked. */
const STAGES = ["Checks", "Versions", "Release PR", "Merge", "Tags", "Ship"] as const;

/** Reads the units this run released to a test step so far. */
export type ReadTestReleases = () => Promise<ReadonlyMap<string, TestRelease>>;

type Stage = (name: (typeof STAGES)[number]) => void;

/** A new release PR for the picked units: the open ones, or the run's result when it ends here. */
const openRelease = async (
  context: ReleaseContext,
  {
    scope,
    stage,
    testReleases,
  }: { scope: ReadonlySet<string>; stage: Stage; testReleases?: ReadTestReleases },
): Promise<OpenPr[] | boolean> => {
  const { output, progress } = context;
  stage("Versions");
  const planned = await progress.during(
    "Planning each app's version with changesets, and what its target ships",
    "thinking",
    () => prepareRelease(context, scope),
  );
  // Read as late as can be: a test version counts only once it is out.
  const prepared = { ...planned, testReleases: await testReleases?.() };
  if (prepared.bumps.length === 0 && prepared.packages === 0) {
    printSummary(context, prepared);
    output.line(
      paint("dim", "  Nothing to version for these units: the others wait for a later release."),
    );
    return true;
  }
  stage("Release PR");
  return (await openReleasePr(context, prepared)) ?? false;
};

/** The open release PRs, each checked first: said ready, or fixed or left when out of date. */
const pickUpRelease = async (
  context: ReleaseContext,
  { prs, scope }: { prs: OpenPr[]; scope: ReadonlySet<string> },
): Promise<Picked | boolean> => {
  const settled = await settleReleasePrs(context, { prs, scope });
  if (settled === null) return false;
  if (settled === "left") return true;
  const waiting = context.release.flow.approval === "required" ? "approval" : "a merge";
  context.progress.say(
    "thinking",
    `↻ Picking up release ${listed(settled.prs.map(({ number }) => `#${number}`))}: still waiting for ${waiting}`,
  );
  context.output.line(paint("dim", `    To cancel it, close it on ${hostLabel(context)}.`));
  return settled;
};

/** The release PRs this run waits on, said as it picks up; the run's result when it ends here. */
const releasePrsOf = async (
  context: ReleaseContext,
  {
    step,
    scope,
    missing,
    stage,
    testReleases,
  }: {
    step: ReleaseStep;
    scope: ReadonlySet<string>;
    missing: readonly ReleaseTag[];
    stage: Stage;
    testReleases?: ReadTestReleases;
  },
): Promise<Picked | boolean> => {
  if (step.step === "release-pr") {
    const opened = await openRelease(context, { scope, stage, testReleases });
    return typeof opened === "boolean" ? opened : { context, prs: opened };
  }
  if (step.step === "wait-merge") return pickUpRelease(context, { prs: step.prs, scope });
  if (missing.length === 0) return { context, prs: [] };
  context.progress.say("thinking", `↻ Picking up a merged release`);
  context.output.line(
    paint(
      "dim",
      `    Left to do: tag ${plural(missing.length, "version")} → ship ${destination(
        context,
        missing.map(({ app }) => app),
        entry(context),
      )}`,
    ),
  );
  return { context, prs: [] };
};

/** The versions merged and not tagged yet that nobody picked: this run leaves them as they are. */
const sayUnpicked = ({ output }: ReleaseContext, unpicked: readonly ReleaseTag[]) =>
  unpicked
    .filter(({ needsTag }) => needsTag)
    .forEach(({ app, version }) =>
      output.line(paint("dim", `  · ${app} ${version} is merged too, and not picked: it waits`)),
    );

/**
 * `release`, to the first environment: the release PR, the wait for its merge, the tags, then the ship. It reads where things
 * stand first, so a run stopped anywhere picks up where it left off. False when something failed.
 */
export const releaseToEntry = async (
  context: ReleaseContext,
  {
    via,
    scope,
    held,
    testReleases,
    startsHere = () => true,
  }: {
    via?: DeployPath;
    /** Whether a unit's releases start at this step: one taken along that starts elsewhere is only tagged. */
    startsHere?: (unit: string) => boolean;
    /** Takes the runs started, for the caller to follow. */
    held?: StartedRun[];
    /** The units it covers, picked already; asked when absent. */
    scope?: ReadonlySet<string>;
    /** What this run released to test steps before, for the summary to say. */
    testReleases?: ReadTestReleases;
  } = {},
): Promise<boolean> => {
  const { output, services, progress } = context;
  const stage = (name: (typeof STAGES)[number]) => progress.stage(STAGES, STAGES.indexOf(name));
  // Before the first question: a Node.js no unit that builds can use stops the run at once.
  const building = unitsThatBuild(context, context.release.units);
  if (building.length > 0 && !(await runtimeMeetsRanges(context, building))) return false;
  const picked = scope
    ? { scope, info: await readScope(context, entry(context)) }
    : await pickScope(context, entry(context));
  if (!picked || picked.scope.size === 0) {
    progress.say("resting", paint("dim", "Nothing ran."));
    return true;
  }
  stage("Checks");
  if (!(await preflight(context, picked.scope))) return false;
  const picking = context.release.units.filter(({ name }) => picked.scope.has(name));
  if (
    !(await checkEnvBeforeDeploy(context, {
      environment: entry(context),
      units: picking,
    }))
  ) {
    return false;
  }
  const covered = picked.info.filter(({ app }) => picked.scope.has(app));
  const [releasePrs, untagged] = await progress.during(
    "Looking for an open release PR and versions not tagged yet",
    "thinking",
    () => Promise.all([services.codeHost.openPrsFrom(RELEASE_BRANCH_PREFIX), missingTags(context)]),
  );
  const missing = untagged.filter(({ app }) => picked.scope.has(app));
  const unpicked = untagged.filter((tag) => !missing.includes(tag));
  sayUnpicked(context, unpicked);
  const changing = new Set(
    covered.filter(({ changesets }) => changesets > 0).map(({ app }) => app),
  );
  const step = nextStep({
    pending: changing.size,
    releasePrs,
    // Another unit's tag can wait for the release PR: its version stays, and both go out together.
    untagged: missing.filter(({ app }) => changing.has(app)).length,
  });
  if (step.step === "release-pr" && !(await mayVersion(context))) return false;
  const built = await buildBeforeRelease(context, picking);
  if (!built) return false;
  const pickedUp = await releasePrsOf(context, {
    step,
    scope: picked.scope,
    missing,
    stage,
    testReleases,
  });
  if (typeof pickedUp === "boolean") return pickedUp;
  let current = pickedUp.context;
  const { prs } = pickedUp;
  if (prs.length > 0) stage("Merge");
  let queue = prs;
  while (queue.length > 0) {
    const [pr, ...remaining] = queue;
    if (!pr) break;
    output.line();
    const outcome = await waitForMerge(current, pr);
    if (outcome === "closed") {
      progress.say("resting", `○ Release #${pr.number} was closed: nothing shipped.`);
      output.line(paint("dim", "    Run shiplane to open a new release with everything pending."));
      return true;
    }
    if (outcome === "left") {
      output.line(paint("dim", `  Left #${pr.number} waiting. Run shiplane once it's approved.`));
      return true;
    }
    progress.say("happy", `${paint("green", "✓")} Release PR #${pr.number} merged`);
    // Each PR left is checked against what just merged, before it is waited on.
    const settled = await settleReleasePrs(current, {
      prs: remaining,
      scope: picked.scope,
      merged: pr,
    });
    if (settled === null) return false;
    if (settled === "left") return true;
    current = settled.context;
    queue = settled.prs;
  }
  if (prs.length > 0) {
    const pulled = await pullDefault(current);
    if (!pulled) return false;
    current = pulled;
  }
  // What a merge brought goes out whole; what waited before it and was not picked still waits.
  const waiting = new Set(unpicked.map(({ tag }) => tag));
  const tags =
    prs.length > 0 ? (await missingTags(current)).filter(({ tag }) => !waiting.has(tag)) : missing;
  if (tags.length > 0) stage("Tags");
  if (!(await tagRelease(current, tags))) return false;
  stage("Ship");
  // A unit the release took along unpicked is tagged with the rest, so it ships with them too.
  return shipTo(current, entry(current), {
    scope: new Set([...picked.scope, ...tags.map(({ app }) => app).filter(startsHere)]),
    envChecked: picked.scope,
    // A merge moved the versions: what was built before it is not what ships.
    built: prs.length > 0 ? new Set() : built,
    via,
    held,
  });
};
