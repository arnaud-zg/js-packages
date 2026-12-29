import type { MergeMethod, OpenPr, WaitAction } from "../domain/releasePr";
import type { ReleaseContext } from "./context";
import { mergeChoices, waitKey } from "../domain/releasePr";
import { fail, hostLabel, keyHints, paint, reasonOf } from "./say";
import { mergesAlone } from "./targets";

const POLL_MS = 15_000;

/** How a wait for the release PR ends: merged, closed on the host, or left to a later run. */
export type WaitOutcome = "merged" | "closed" | "left";

/** Merges the pull request with the method the person picks. A host refuses approving your own PR. */
const mergeHere = async (context: ReleaseContext, pr: OpenPr) => {
  const { choices, initial } = mergeChoices(await context.services.codeHost.mergeMethods());
  if (choices.length === 0) {
    fail(
      context,
      "No merge method",
      `the repository allows none: merge it on ${hostLabel(context)}.`,
    );
    return;
  }
  const method = await context.prompter.select<MergeMethod | "no">(
    `Merge #${pr.number} into main?`,
    [...choices, { value: "no", label: "Not now" }],
    initial,
  );
  if (!method || method === "no") {
    context.output.line(paint("dim", "  Not merged."));
    return;
  }
  await context.services.codeHost.merge(pr, method);
};

/** Merges as the host preselects, with nobody asked: null once taken, or why not yet. */
const mergeUnattended = async (context: ReleaseContext, pr: OpenPr): Promise<string | null> => {
  const { codeHost } = context.services;
  try {
    const { initial } = mergeChoices(await codeHost.mergeMethods());
    return initial
      ? await codeHost.mergeUnattended(pr, initial)
      : "the repository allows no merge method";
  } catch (error) {
    return reasonOf(error);
  }
};

const ACTIONS: Record<WaitAction, (context: ReleaseContext, pr: OpenPr) => Promise<void>> = {
  diff: (context, pr) => context.services.codeHost.showDiff(pr),
  merge: mergeHere,
  open: (context, pr) => context.services.codeHost.openInBrowser(pr),
};

/** The keys a wait offers; no merge from here when someone else approves, or shiplane merges. */
const hintsFor = (context: ReleaseContext, mergeKey: boolean) => [
  { key: "d", label: "see the diff" },
  ...(mergeKey ? [{ key: "m", label: "merge it from here" }] : []),
  { key: "o", label: `open it on ${hostLabel(context)}` },
  { key: "Ctrl-C", label: "leave, continue later" },
];

/** What the wait is for: the host's own rules, someone's approval, or a merge by hand. */
const sayWaiting = (
  context: ReleaseContext,
  { pr, approvalRequired }: { pr: OpenPr; approvalRequired: boolean },
) => {
  const { output } = context;
  if (mergesAlone(context)) {
    output.line(
      paint("dim", `    Merges by itself, without a review, once ${hostLabel(context)} allows it.`),
    );
    return;
  }
  if (!approvalRequired) {
    output.line(
      paint(
        "dim",
        `    Review and merge it here or on ${hostLabel(context)}; this carries on by itself once merged.`,
      ),
    );
    return;
  }
  output.line(`    Waiting for approval on #${pr.number}. This can take a while.`);
  output.line(paint("dim", "    It's safe to leave: run shiplane later and it picks up here."));
};

/**
 * Polls the host until the PR merges or closes; in a terminal the person can also read the diff
 * (d), merge from here (m, unless approval is required) or open it in the browser (o). Without a
 * terminal, a release waiting on someone's approval is left for a later run instead. With
 * `autoRelease` on the step, it asks the host to merge at each poll until the host takes it. With `minutes`,
 * it leaves the PR open after that long, or at once when it conflicts: nobody is there to fix it.
 */
export const waitForMerge = async (
  context: ReleaseContext,
  pr: OpenPr,
  { minutes }: { minutes?: number } = {},
): Promise<WaitOutcome> => {
  const { output, prompter, services } = context;
  const approvalRequired = context.release.flow.approval === "required";
  const merges = mergesAlone(context);
  output.line(`  ${paint("green", "✓")} Release PR  ${paint("cyan", pr.url)}`);
  sayWaiting(context, { pr, approvalRequired });
  if (approvalRequired && !prompter.interactive) {
    const state = await services.codeHost.prState(pr).catch(() => "OPEN" as const);
    if (state === "OPEN") return "left";
    return state === "MERGED" ? "merged" : "closed";
  }
  // A PR the host can no longer merge gets no merge key: the merge could only fail.
  const blocked = (await services.codeHost.conflicts?.(pr).catch(() => false)) ?? false;
  if (blocked && minutes !== undefined) {
    output.line(paint("yellow", `    #${pr.number} conflicts with main: it can no longer merge.`));
    return "left";
  }
  if (blocked) {
    output.line(
      paint(
        "yellow",
        `    #${pr.number} can no longer merge: leave with Ctrl-C and run shiplane to fix it.`,
      ),
    );
  }
  const hints = hintsFor(context, !approvalRequired && !merges && !blocked);
  if (prompter.interactive) {
    output.line();
    output.line(`    ${keyHints(hints)}`);
  }
  output.line();
  const keys = prompter.interactive
    ? hints.map(({ key }) => key).filter((key) => key.length === 1)
    : [];
  let toMerge = merges && !blocked;
  let refusal: string | null = null;
  const polls = minutes === undefined ? Infinity : (minutes * 60_000) / POLL_MS;
  for (let poll = 1; ; poll += 1) {
    const state = await services.codeHost.prState(pr).catch(() => "OPEN" as const);
    if (state !== "OPEN") return state === "MERGED" ? "merged" : "closed";
    if (toMerge) {
      const reason = await mergeUnattended(context, pr);
      if (reason === null) {
        // Taken once is enough: a merge queue may keep it open for a while.
        toMerge = false;
        continue;
      }
      if (reason !== refusal) {
        output.line(paint("dim", `    Not yet: ${reason}`));
        refusal = reason;
      }
    }
    if (poll >= polls) return "left";
    const key = await prompter.waitForKey(
      approvalRequired
        ? `Waiting for #${pr.number} to be approved and merged`
        : `Waiting for #${pr.number} to merge`,
      POLL_MS,
      keys,
    );
    const action = key && keys.includes(key) ? waitKey(key) : null;
    if (action) await ACTIONS[action](context, pr);
  }
};
