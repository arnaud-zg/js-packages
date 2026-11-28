import type { OpenPr } from "../domain/releasePr";
import type { ReleaseContext } from "./context";
import { isReleaseSubject } from "../domain/tags";
import { plural } from "../domain/words";
import { openReleasePr } from "./openReleasePr";
import { prepareRelease } from "./prepareRelease";
import { MANIFEST } from "./readScope";
import { listed, paint } from "./say";
import { runSteps } from "./steps";

/** Why a release PR is out of date: the host cannot merge it, or main gained other work. */
interface Staleness {
  conflicts: boolean;
  /** Commits main gained since the PR opened, other releases left out: its changelog misses them. */
  landed: string[];
}

type Settled = { context: ReleaseContext; prs: OpenPr[] } | "left" | null;

const stalenessOf = async (context: ReleaseContext, pr: OpenPr): Promise<Staleness> => {
  const { codeHost, sourceControl } = context.services;
  const { originMain } = await sourceControl.position();
  const [conflicts, since] = await Promise.all([
    codeHost.conflicts?.(pr).catch(() => false) ?? false,
    pr.head ? sourceControl.commitsBetween(pr.head, originMain).catch(() => []) : [],
  ]);
  const landed = since
    .map(({ subject }) => subject)
    .filter((subject) => !isReleaseSubject(subject));
  return { conflicts, landed };
};

/** The files the PR and main both changed since it left main. */
const bothChanged = async (context: ReleaseContext, pr: OpenPr) => {
  const { sourceControl } = context.services;
  if (!pr.head || !sourceControl.mergeBase) return [];
  const { originMain } = await sourceControl.position();
  const base = await sourceControl.mergeBase(pr.head, originMain);
  if (!base) return [];
  const [ours, theirs] = await Promise.all([
    sourceControl.diffNames(base, pr.head),
    sourceControl.diffNames(base, originMain),
  ]);
  return ours.filter((file) => theirs.includes(file));
};

/** The units a release PR versions: those whose manifest it changed since it left main. */
const releasedBy = async (context: ReleaseContext, pr: OpenPr) => {
  const { sourceControl } = context.services;
  if (!pr.head || !sourceControl.mergeBase) return new Set<string>();
  const { originMain } = await sourceControl.position();
  const base = await sourceControl.mergeBase(pr.head, originMain);
  const files = base ? await sourceControl.diffNames(base, pr.head) : [];
  return new Set(
    context.release.units
      .filter(({ dir }) => files.includes(`${dir}/${MANIFEST}`))
      .map(({ name }) => name),
  );
};

const explain = async (
  context: ReleaseContext,
  { pr, merged, staleness }: { pr: OpenPr; merged?: OpenPr; staleness: Staleness },
) => {
  const { output, progress } = context;
  if (!staleness.conflicts) {
    progress.say(
      "thinking",
      `↻ Release #${pr.number} is out of date: ${plural(staleness.landed.length, "commit")} landed on main since.`,
    );
    return;
  }
  const why = merged
    ? `#${merged.number} merged first and changed the same files.`
    : "it can no longer merge with main.";
  output.line();
  output.line(
    `  ${paint(["bold", "yellow"], "!")} ${paint("bold", `#${pr.number} is out of date: ${why}`)}`,
  );
  const files = await bothChanged(context, pr);
  if (files.length > 0) output.line(`      both changed  ${files.join(", ")}`);
  output.line(
    paint(
      "dim",
      `      #${pr.number} only holds what shiplane wrote, so it can be written again from main.`,
    ),
  );
  output.line();
};

/** What to do by hand, and what the next run does. */
const byHand = ({ output, services }: ReleaseContext, pr: OpenPr) => {
  const checkout = services.codeHost.checkoutLine?.(pr) ?? `check out #${pr.number}'s branch`;
  output.line(`  ${paint("dim", "○")} Left #${pr.number}. It has to be fixed by hand:`);
  output.line(`      ${checkout} && git merge origin/main`);
  output.line("      fix the conflicts, commit, git push");
  output.line(`    Then run shiplane: it sees #${pr.number} fixed and offers to merge it.`);
};

/** Versions it again, asked in a terminal; with --yes without asking; else left. */
const pick = async (context: ReleaseContext, pr: OpenPr): Promise<"again" | "leave"> => {
  const { options, output, prompter } = context;
  if (options.yes) {
    output.line(
      `--yes: versioning #${pr.number} again from main as a new PR; nothing existing is overwritten.`,
    );
    return "again";
  }
  if (!prompter.interactive) {
    output.line(paint("yellow", "Not a terminal: nothing changed."));
    return "leave";
  }
  const picked = await prompter.select<"again" | "leave">(
    `#${pr.number}`,
    [
      {
        value: "again",
        label: "Version it again from main",
        hint: `opens a new PR, closes #${pr.number} (its branch is kept)`,
      },
      { value: "leave", label: "Leave it", hint: `you fix #${pr.number} by hand` },
    ],
    "again",
  );
  return picked ?? "leave";
};

/** Said on the PR it replaces, so a reviewer landing there knows where to go and that nothing is lost. */
const replacedComment = (
  replacement: readonly OpenPr[],
  { merged, staleness }: { merged?: OpenPr; staleness: Staleness },
) => {
  const reason = staleness.conflicts
    ? `Closed by shiplane: ${merged ? `#${merged.number} merged first and changed the same files` : "it could no longer merge with main"}, so it was versioned again from main.`
    : `Closed by shiplane: ${plural(staleness.landed.length, "commit")} ${staleness.landed.length === 1 ? "was" : "were"} merged into main after this release PR was opened, so its changelog no longer matched what would ship.`;
  return [
    reason,
    `Replaced by ${listed(replacement.map(({ number }) => `#${number}`))}, which versions everything merged so far. Please review that one.`,
    "Its branch is kept: reopen this PR to get it back.",
    "",
    ...staleness.landed.map((subject) => `- ${subject}`),
  ].join("\n");
};

/**
 * Versions an out-of-date PR again from main as a new PR, then closes it. Nothing existing is
 * written: it stops, saying why, when the PR holds a commit shiplane did not make or main
 * already released all it held.
 */
const again = async (
  context: ReleaseContext,
  {
    pr,
    merged,
    staleness,
    scope,
  }: { pr: OpenPr; merged?: OpenPr; staleness: Staleness; scope: ReadonlySet<string> },
): Promise<{ context: ReleaseContext; opened: OpenPr[] } | "left" | null> => {
  const { output, services } = context;
  const { originMain } = await services.sourceControl.position();
  const onBranch = pr.head
    ? await services.sourceControl.commitsBetween(originMain, pr.head).catch(() => [])
    : [];
  const foreign = onBranch.filter(({ subject }) => !isReleaseSubject(subject));
  if (foreign.length > 0) {
    output.line(
      `  ${paint("red", "✗")} #${pr.number} has ${foreign.length === 1 ? "a commit" : "commits"} shiplane didn't make: ${foreign.map(({ subject }) => subject).join("; ")}`,
    );
    output.line(
      `    Nothing changed. Fix #${pr.number} by hand, or drop that commit, then run shiplane.`,
    );
    byHand(context, pr);
    return "left";
  }
  const from = await services.sourceControl.defaultBranch();
  const pulled = await runSteps(context, [
    { label: `switch to ${from}`, run: () => services.sourceControl.switchTo(from) },
    { label: `pull ${from}`, run: () => services.sourceControl.pull() },
  ]);
  if (!pulled) return null;
  const fresh = { ...context, release: await context.load() };
  const apps = await releasedBy(fresh, pr);
  const prepared = await prepareRelease(fresh, apps.size > 0 ? apps : scope);
  if (prepared.bumps.length === 0 && prepared.packages === 0) {
    output.line(
      `  ${paint("dim", "○")} #${pr.number} has nothing left to release: main already has it. Close #${pr.number}.`,
    );
    return "left";
  }
  const opened = await openReleasePr(fresh, prepared, [pr]);
  if (!opened) return null;
  await services.codeHost.closePr(pr, replacedComment(opened, { merged, staleness }));
  output.line(
    `  ${paint("green", "✓")} Opened ${listed(opened.map(({ number }) => `#${number}`))}${fresh.release.flow.approval === "required" ? " (needs approval again)" : ""}  ${paint("green", "✓")} Closed #${pr.number}, with a comment pointing to it`,
  );
  return { context: fresh, opened };
};

/**
 * Each release PR checked before it is waited on: one that is out of date is said with why, then
 * versioned again from main or left to fix by hand; one that merges is said ready. `merged` is
 * the PR this run merged just before, when there is one. "left" when the person leaves one.
 */
export const settleReleasePrs = async (
  context: ReleaseContext,
  { prs, scope, merged }: { prs: OpenPr[]; scope: ReadonlySet<string>; merged?: OpenPr },
): Promise<Settled> => {
  let current = context;
  const kept: OpenPr[] = [];
  for (const pr of prs) {
    const staleness = await stalenessOf(current, pr);
    if (!staleness.conflicts && staleness.landed.length === 0) {
      if (!merged && current.services.codeHost.conflicts) {
        current.progress.say("thinking", `↻ #${pr.number} merges cleanly: ready to merge.`);
      }
      kept.push(pr);
      continue;
    }
    await explain(current, { pr, merged, staleness });
    if ((await pick(current, pr)) === "leave") {
      byHand(current, pr);
      return "left";
    }
    if (!staleness.conflicts) {
      current.output.line(paint("dim", "    Replacing it so the changelog matches what ships."));
    }
    const done = await again(current, { pr, merged, staleness, scope });
    if (done === null || done === "left") return done;
    current = done.context;
    kept.push(...done.opened);
  }
  return { context: current, prs: kept };
};
