import type { DeployPath } from "../domain/deploys";
import type { OpenPr, ReleaseStep } from "../domain/releasePr";
import type { ReleaseTag } from "../domain/tags";
import type { Choice } from "../ports/terminal.port";
import type { ReleaseContext } from "./context";
import type { FixHow } from "./openReleasePr";
import { nextStep, RELEASE_BRANCH_PREFIX } from "../domain/releasePr";
import { plural } from "../domain/words";
import { buildBeforeRelease } from "./buildBeforeRelease";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { mayVersion, openReleasePr, printSummary, versionAgain } from "./openReleasePr";
import { pickScope } from "./pickScope";
import { prepareRelease } from "./prepareRelease";
import { MANIFEST } from "./readScope";
import { preflight } from "./requirements";
import { hostLabel, listed, paint } from "./say";
import { shipTo } from "./ship";
import { runSteps } from "./steps";
import { missingTags, tagRelease } from "./tagRelease";
import { destination, entry } from "./targets";
import { waitForMerge } from "./waitForMerge";

/** The commits main gained since a release PR's branch, or none when the host did not say. */
const movedPast = async (context: ReleaseContext, pr: OpenPr, originMain: string) => {
  if (!pr.head) return [];
  return context.services.sourceControl.commitsBetween(pr.head, originMain).catch(() => []);
};

/** Why a stale release PR closed, said on it, so a reviewer landing there knows where to go. */
const closedComment = (replacement: readonly OpenPr[], subjects: readonly string[]) =>
  [
    `Closed by shiplane: ${plural(subjects.length, "commit")} ${subjects.length === 1 ? "was" : "were"} merged into main after this release PR was opened, so its changelog no longer matched what would ship.`,
    `Replaced by ${listed(replacement.map(({ number }) => `#${number}`))}, which versions everything merged so far. Please review that one.`,
    "",
    ...subjects.map((subject) => `- ${subject}`),
  ].join("\n");

/**
 * Release PRs main moved past are replaced: a fresh one versions everything merged, then each
 * stale one closes with a comment pointing to it. The open ones, or null when that failed.
 */
const refreshStale = async (
  context: ReleaseContext,
  prs: OpenPr[],
  scope: ReadonlySet<string>,
): Promise<OpenPr[] | null> => {
  const { originMain } = await context.services.sourceControl.position();
  const moved = await Promise.all(prs.map((pr) => movedPast(context, pr, originMain)));
  const subjects = [...new Set(moved.flat().map(({ subject }) => subject))];
  if (subjects.length === 0) return prs;
  const { output, progress } = context;
  const names = listed(prs.map(({ number }) => `#${number}`));
  progress.say(
    "thinking",
    `↻ Release ${names} is out of date: ${plural(subjects.length, "commit")} landed on main since.`,
  );
  output.line(paint("dim", "    Replacing it so the changelog matches what ships."));
  return replaceReleases(context, { prs, scope, why: (opened) => closedComment(opened, subjects) });
};

/** Opens a release of everything merged in place of `prs`, then closes each with `why`. */
const replaceReleases = async (
  context: ReleaseContext,
  {
    prs,
    scope,
    why,
  }: { prs: OpenPr[]; scope: ReadonlySet<string>; why: (opened: OpenPr[], pr: OpenPr) => string },
): Promise<OpenPr[] | null> => {
  const prepared = await prepareRelease(context, scope);
  const opened = await openReleasePr(context, prepared, prs);
  if (!opened) return null;
  for (const pr of prs) await context.services.codeHost.closePr(pr, why(opened, pr));
  context.output.line(
    `  ${paint("green", "✓")} Opened ${listed(opened.map(({ number }) => `#${number}`))}${context.release.flow.approval === "required" ? " (needs approval again)" : ""}  ${paint("green", "✓")} Closed ${listed(prs.map(({ number }) => `#${number}`))}, with a comment pointing to it`,
  );
  return opened;
};

/** Why a release PR closed after another merged: it conflicted, or went with one that did. */
const conflictComment = (
  { merged, blocked }: { merged: OpenPr; blocked: readonly OpenPr[] },
  replacement: readonly OpenPr[],
  pr: OpenPr,
) =>
  [
    blocked.includes(pr)
      ? `Closed by shiplane: #${merged.number} merged first and changed the same files, so this release PR could no longer merge.`
      : `Closed by shiplane: ${listed(blocked.map(({ number }) => `#${number}`))} could no longer merge after #${merged.number}, and one release versions everything pending, so this one was replaced with it.`,
    `Replaced by ${listed(replacement.map(({ number }) => `#${number}`))}, versioned from main after #${merged.number}. Please review that one.`,
  ].join("\n");

/** The units a release PR versions: those whose manifest it changed since it left main. */
const releasedBy = async (context: ReleaseContext, pr: OpenPr): Promise<Set<string>> => {
  const { sourceControl } = context.services;
  if (!pr.head || !sourceControl.mergeBase) return new Set();
  const { originMain } = await sourceControl.position();
  const base = await sourceControl.mergeBase(pr.head, originMain);
  const files = base ? await sourceControl.diffNames(base, pr.head) : [];
  return new Set(
    context.release.units
      .filter(({ dir }) => files.includes(`${dir}/${MANIFEST}`))
      .map(({ name }) => name),
  );
};

type Fix = "merge" | "rebuild" | "replace" | "leave";
type Fixable = OpenPr & { branch: string; head: string };

/** Says why `pr` cannot merge: which PR went first, the files both changed, and that it is written again. */
const explainConflict = async (
  context: ReleaseContext,
  { pr, merged }: { pr: OpenPr; merged: OpenPr },
) => {
  const { output, services } = context;
  const { sourceControl } = services;
  const { originMain } = await sourceControl.position();
  const base =
    pr.head && sourceControl.mergeBase ? await sourceControl.mergeBase(pr.head, originMain) : null;
  const [ours, theirs] =
    base && pr.head
      ? await Promise.all([
          sourceControl.diffNames(base, pr.head),
          sourceControl.diffNames(base, originMain),
        ])
      : [[], []];
  const both = ours.filter((file) => theirs.includes(file));
  output.line();
  output.line(
    `  ${paint(["bold", "yellow"], "!")} ${paint("bold", `#${pr.number} can no longer merge: #${merged.number} merged first and changed the same files.`)}`,
  );
  if (both.length > 0) output.line(`      both changed  ${both.join(", ")}`);
  output.line(
    paint(
      "dim",
      `      shiplane wrote every file in #${pr.number} (versions, changelogs, changesets), so it can write them again from main.`,
    ),
  );
  output.line();
};

/** What the person can pick for `pr`, merge first: a rebuild only where force pushes are allowed. */
const fixChoices = (
  pr: OpenPr,
  { fixable, rebuild, dropped }: { fixable: Fixable | null; rebuild: boolean; dropped: number },
): Choice<Fix>[] => [
  ...(fixable
    ? [
        {
          value: "merge" as const,
          label: "Merge main into it, then version it again",
          hint: "same PR, a plain push, its commits stay",
        },
      ]
    : []),
  ...(fixable && rebuild
    ? [
        {
          value: "rebuild" as const,
          label: "Rebuild it from main, then version it again",
          hint: `same PR, force-pushes ${fixable.branch} only, drops ${plural(dropped, "commit")}`,
        },
      ]
    : []),
  {
    value: "replace",
    label: "Replace it with a new release PR",
    hint: `closes #${pr.number}, opens one versioned from main`,
  },
  { value: "leave", label: "Leave it as it is", hint: "fix it yourself, then run shiplane" },
];

/** Lays out the force push and asks for it, no by default; never answered by --yes. */
const confirmForcePush = async (
  context: ReleaseContext,
  { pr, subjects }: { pr: Fixable; subjects: readonly string[] },
) => {
  const { output, prompter, services } = context;
  const from = await services.sourceControl.defaultBranch();
  output.line();
  output.line(
    `  ${paint(["bold", "yellow"], "!")} ${paint("bold", "Force push, this branch only:")}`,
  );
  output.line(`      branch    ${pr.branch}  (#${pr.number})`);
  output.line(
    `      drops     ${plural(subjects.length, "commit")} main does not have: ${subjects.join("; ")}`,
  );
  output.line(`      new base  origin/${from}`);
  output.line(`      guard     refused if origin's branch moved off ${pr.head.slice(0, 7)}`);
  output.line();
  const yes = await prompter.confirm(`Force-push ${pr.branch}, and only it?`, false);
  if (!yes) output.line(paint("dim", "  Not force-pushed."));
  return yes;
};

/** The fix for `pr`: asked in a terminal; with --yes the one that never force-pushes; else none. */
const pickFix = async (
  context: ReleaseContext,
  { pr, fixable, rebuild }: { pr: OpenPr; fixable: Fixable | null; rebuild: boolean },
): Promise<Fix> => {
  const { output, prompter, options, services } = context;
  if (options.yes || !prompter.interactive) {
    if (!options.yes) {
      output.line(
        paint(
          "yellow",
          `Not a terminal: left #${pr.number}. Run shiplane in a terminal to pick a fix, or with --yes to merge main into it.`,
        ),
      );
      return "leave";
    }
    output.line(
      fixable
        ? `--yes: merging main into #${pr.number}, the fix that never force-pushes.`
        : `--yes: replacing #${pr.number} with a release versioned from main, as its branch is not known.`,
    );
    return fixable ? "merge" : "replace";
  }
  const { originMain } = await services.sourceControl.position();
  const subjects = fixable
    ? (await services.sourceControl.commitsBetween(originMain, fixable.head)).map(
        ({ subject }) => subject,
      )
    : [];
  let offerRebuild = rebuild;
  for (;;) {
    const picked = await prompter.select<Fix>(
      `How should #${pr.number} be fixed?`,
      fixChoices(pr, { fixable, rebuild: offerRebuild, dropped: subjects.length }),
      fixable ? "merge" : "replace",
    );
    if (!picked) return "leave";
    if (picked !== "rebuild" || !fixable) return picked;
    if (await confirmForcePush(context, { pr: fixable, subjects })) return "rebuild";
    offerRebuild = false;
  }
};

/**
 * The release PRs left once `merged` went in. For each one the host can no longer merge, the
 * person is told why and picks the fix; "left" when they leave one as it is.
 */
const fixConflicting = async (
  context: ReleaseContext,
  { merged, remaining, scope }: { merged: OpenPr; remaining: OpenPr[]; scope: ReadonlySet<string> },
): Promise<{ context: ReleaseContext; prs: OpenPr[] } | "left" | null> => {
  const { conflicts } = context.services.codeHost;
  if (!conflicts || remaining.length === 0) return { context, prs: remaining };
  const flags = await Promise.all(remaining.map((pr) => conflicts(pr).catch(() => false)));
  const blocked = remaining.filter((_, index) => flags[index]);
  if (blocked.length === 0) return { context, prs: remaining };
  let current = context;
  for (const pr of blocked) {
    await explainConflict(current, { pr, merged });
    const { sourceControl, codeHost } = current.services;
    const apps = await releasedBy(current, pr);
    const fixable =
      pr.branch && pr.head && apps.size > 0 && sourceControl.mergeKeeping && codeHost.editPr
        ? { ...pr, branch: pr.branch, head: pr.head }
        : null;
    // A force push only ever lands on a release PR's own branch, against the head read here.
    const rebuild = Boolean(
      fixable?.branch.startsWith(RELEASE_BRANCH_PREFIX) &&
      sourceControl.rebuildFrom &&
      sourceControl.forcePushRelease,
    );
    const fix = await pickFix(current, { pr, fixable, rebuild });
    if (fix === "leave") {
      current.output.line(
        paint("dim", `  Left #${pr.number} as it is. Fix it, or run shiplane again to pick a fix.`),
      );
      return "left";
    }
    if (fix === "replace" || !fixable)
      return replaceAfterConflict(current, { merged, remaining, blocked, scope });
    const how: FixHow | null =
      fix === "rebuild" && sourceControl.rebuildFrom && sourceControl.forcePushRelease
        ? {
            kind: "rebuild",
            rebuildFrom: sourceControl.rebuildFrom,
            forcePushRelease: sourceControl.forcePushRelease,
          }
        : sourceControl.mergeKeeping
          ? { kind: "merge", mergeKeeping: sourceControl.mergeKeeping }
          : null;
    if (!how) return replaceAfterConflict(current, { merged, remaining, blocked, scope });
    current.progress.say(
      "thinking",
      how.kind === "rebuild"
        ? `↻ Rebuilding #${pr.number} from main, then versioning it again`
        : `↻ Merging main into #${pr.number}, then versioning it again`,
    );
    const fresh = await versionAgain(current, { pr: fixable, apps, how });
    if (!fresh) return null;
    current = fresh;
  }
  return { context: current, prs: remaining };
};

/** Every release PR left, replaced by one release versioned from main. */
const replaceAfterConflict = async (
  context: ReleaseContext,
  {
    merged,
    remaining,
    blocked,
    scope,
  }: { merged: OpenPr; remaining: OpenPr[]; blocked: OpenPr[]; scope: ReadonlySet<string> },
): Promise<{ context: ReleaseContext; prs: OpenPr[] } | null> => {
  const one = blocked.length === 1;
  context.progress.say(
    "thinking",
    `↻ Release ${listed(blocked.map(({ number }) => `#${number}`))} ${one ? "conflicts" : "conflict"} with #${merged.number}, merged before ${one ? "it" : "them"}: replacing ${one ? "it" : "them"} from main.`,
  );
  const from = await context.services.sourceControl.defaultBranch();
  const pulled = await runSteps(context, [
    { label: `switch to ${from}`, run: () => context.services.sourceControl.switchTo(from) },
    { label: `pull ${from}`, run: () => context.services.sourceControl.pull() },
  ]);
  if (!pulled) return null;
  const fresh = { ...context, release: await context.load() };
  const opened = await replaceReleases(fresh, {
    prs: remaining,
    scope,
    why: (replacement, pr) => conflictComment({ merged, blocked }, replacement, pr),
  });
  return opened ? { context: fresh, prs: opened } : null;
};

const STAGES = ["What to release", "Versions", "Release PR", "Merge", "Tags", "Ship"] as const;

type Stage = (name: (typeof STAGES)[number]) => void;

/** A new release PR for the picked units: the open ones, or the run's result when it ends here. */
const openRelease = async (
  context: ReleaseContext,
  { scope, stage }: { scope: ReadonlySet<string>; stage: Stage },
): Promise<OpenPr[] | boolean> => {
  const { output, progress } = context;
  stage("Versions");
  const prepared = await progress.during(
    "Planning each app's version with changesets, and what its target ships",
    "thinking",
    () => prepareRelease(context, scope),
  );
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

/** The open release PRs, replaced when main moved past them; false when that failed. */
const pickUpRelease = async (
  context: ReleaseContext,
  { prs, scope }: { prs: OpenPr[]; scope: ReadonlySet<string> },
): Promise<OpenPr[] | false> => {
  const fresh = await refreshStale(context, prs, scope);
  if (!fresh) return false;
  if (fresh !== prs) return fresh;
  const waiting = context.release.flow.approval === "required" ? "approval" : "a merge";
  context.progress.say(
    "thinking",
    `↻ Picking up release ${listed(fresh.map(({ number }) => `#${number}`))}: still waiting for ${waiting}`,
  );
  context.output.line(paint("dim", `    To cancel it, close it on ${hostLabel(context)}.`));
  return fresh;
};

/** The release PRs this run waits on, said as it picks up; the run's result when it ends here. */
const releasePrsOf = async (
  context: ReleaseContext,
  {
    step,
    scope,
    missing,
    stage,
  }: {
    step: ReleaseStep;
    scope: ReadonlySet<string>;
    missing: readonly ReleaseTag[];
    stage: Stage;
  },
): Promise<OpenPr[] | boolean> => {
  if (step.step === "release-pr") return openRelease(context, { scope, stage });
  if (step.step === "wait-merge") return pickUpRelease(context, { prs: step.prs, scope });
  if (missing.length === 0) return [];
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
  return [];
};

/**
 * `release`, to the first environment: the release PR, the wait for its merge, the tags, then the ship. It reads where things
 * stand first, so a run stopped anywhere picks up where it left off. False when something failed.
 */
export const releaseToEntry = async (
  context: ReleaseContext,
  { via }: { via?: DeployPath } = {},
): Promise<boolean> => {
  const { output, services, progress } = context;
  const stage = (name: (typeof STAGES)[number]) => progress.stage(STAGES, STAGES.indexOf(name));
  stage("What to release");
  const picked = await pickScope(context, entry(context));
  if (!picked || picked.scope.size === 0) {
    progress.say("resting", paint("dim", "Nothing ran."));
    return true;
  }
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
  const [releasePrs, missing] = await progress.during(
    "Looking for an open release PR and versions not tagged yet",
    "thinking",
    () => Promise.all([services.codeHost.openPrsFrom(RELEASE_BRANCH_PREFIX), missingTags(context)]),
  );
  const step = nextStep({
    pending: covered.reduce((sum, { changesets }) => sum + changesets, 0),
    releasePrs,
    untagged: missing.length,
  });
  if (step.step === "release-pr" && !(await mayVersion(context))) return false;
  const built = await buildBeforeRelease(context, picking);
  if (!built) return false;
  const prs = await releasePrsOf(context, { step, scope: picked.scope, missing, stage });
  if (typeof prs === "boolean") return prs;
  let current = context;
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
    const next = await fixConflicting(current, { merged: pr, remaining, scope: picked.scope });
    if (next === "left") return true;
    if (!next) return false;
    current = next.context;
    queue = next.prs;
  }
  if (prs.length > 0) {
    const from = await services.sourceControl.defaultBranch();
    const pulled = await runSteps(context, [
      { label: `switch to ${from}`, run: () => services.sourceControl.switchTo(from) },
      { label: `pull ${from}`, run: () => services.sourceControl.pull() },
    ]);
    if (!pulled) return false;
    current = { ...context, release: await context.load() };
  }
  const tags = prs.length > 0 ? await missingTags(current) : missing;
  if (tags.length > 0) stage("Tags");
  if (!(await tagRelease(current, tags))) return false;
  stage("Ship");
  // A unit the release took along unpicked is tagged with the rest, so it ships with them too.
  return shipTo(current, entry(current), {
    scope: new Set([...picked.scope, ...tags.map(({ app }) => app)]),
    envChecked: picked.scope,
    // A merge moved the versions: what was built before it is not what ships.
    built: prs.length > 0 ? new Set() : built,
    via,
  });
};
