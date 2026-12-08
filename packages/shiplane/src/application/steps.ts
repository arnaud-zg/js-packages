import type { OpenPr } from "../domain/releasePr";
import type { ReleaseContext } from "./context";
import { CommandFailed } from "../ports/shell.port";
import { fail, paint, reasonOf } from "./say";

/** How a step takes back what it did, and what a person runs when that fails too. */
export interface Undo {
  label: string;
  run: () => Promise<void>;
  byHand: () => string[];
}

/** What a step leaves in place on purpose when a later one fails, and what finishes the job. */
export interface Kept {
  label: string;
  byHand: () => string[];
}

/** One labelled thing a release does; the label is what a dry run or a failure shows. */
export interface Step {
  label: string;
  run: () => Promise<void>;
  /** Run when a later step fails, so a stopped release leaves nothing half done. */
  undo?: Undo;
  /** What stays when a later step fails, said instead of claiming all was undone. */
  kept?: Kept;
}

const MAX_OUTPUT_LINES = 40;

/** What the failed command printed, so the person reads why without running it again. */
const printOutput = ({ output }: ReleaseContext, error: unknown) => {
  if (!(error instanceof CommandFailed) || !error.output) return;
  const lines = error.output.split("\n");
  const shown = lines.slice(-MAX_OUTPUT_LINES);
  if (shown.length < lines.length) {
    output.line(paint("dim", `    … ${lines.length - shown.length} earlier lines`));
  }
  shown.forEach((line) => output.line(paint("dim", `    │ ${line}`)));
};

/** What the failure means and what to run, when the command's own words say. */
const printHint = ({ output }: ReleaseContext, error: unknown) => {
  if (!(error instanceof CommandFailed) || !error.hint) return;
  output.line(`  ${paint("bold", "Why:")} ${error.hint.why}`);
  if (error.hint.run) output.line(`    ${paint("cyan", error.hint.run)}`);
};

/** Takes back the steps that ran, newest first; one that cannot be undone never stops the rest. */
const cancel = async (context: ReleaseContext, ran: readonly Step[]) => {
  const undos = ran.flatMap(({ undo }) => (undo ? [undo] : [])).reverse();
  const kept = ran.flatMap((step) => (step.kept ? [step.kept] : []));
  if (undos.length === 0 && kept.length === 0) return;
  const left: Undo[] = [];
  for (const undo of undos) {
    try {
      await context.progress.during(`undo: ${undo.label}`, "working", undo.run);
    } catch (error) {
      left.push(undo);
      context.progress.say(
        "worried",
        `${paint("red", "✗")} undo ${undo.label}: ${reasonOf(error)}`,
      );
    }
  }
  if (left.length === 0 && kept.length === 0) {
    context.progress.say("resting", paint("dim", "Cancelled: everything this run did is undone."));
    return;
  }
  const commands = [...new Set([...left, ...kept].flatMap(({ byHand }) => byHand()))];
  const these = commands.length > 1 ? "these" : "this";
  const ask = kept.length === 0 ? "run these to finish the cleanup:" : `run ${these} to finish:`;
  fail(
    context,
    "Cancelled, not all of it",
    [...kept.map(({ label }) => label), ask].join("; "),
    commands,
  );
};

/**
 * Runs steps in order, each shown with its place in the run. At the first failure it says why,
 * with the command's own output, hands the error to `failed` and undoes the steps that ran.
 */
export const runSteps = async (
  context: ReleaseContext,
  steps: readonly Step[],
  failed?: (error: unknown) => void,
) => {
  for (const [index, step] of steps.entries()) {
    try {
      await context.progress.during(step.label, "working", step.run, {
        index,
        total: steps.length,
      });
    } catch (error) {
      fail(context, `${step.label} failed`, `${reasonOf(error)}, the steps after it did not run.`);
      printOutput(context, error);
      printHint(context, error);
      failed?.(error);
      await cancel(context, steps.slice(0, index));
      return false;
    }
  }
  return true;
};

/** A branch from the default one; undone by dropping the changes made on it and the branch itself. */
export const branchStep = (
  { services: { sourceControl: source } }: ReleaseContext,
  { branch, from }: { branch: string; from: string },
): Step => {
  let untracked = new Set<string>();
  return {
    label: `branch ${branch} from ${from}`,
    run: async () => {
      untracked = new Set(await source.changedFiles());
      await source.createBranch(branch);
    },
    undo: {
      label: `delete ${branch}`,
      run: async () => {
        const created = (await source.changedFiles()).filter((file) => !untracked.has(file));
        await source.discard(created);
        await source.switchTo(from);
        await source.deleteBranch(branch);
      },
      byHand: () => ["git reset --hard", `git switch ${from}`, `git branch -D ${branch}`],
    },
  };
};

export const pushStep = (
  { services: { sourceControl: source } }: ReleaseContext,
  branch: string,
): Step => ({
  label: `push ${branch}`,
  run: () => source.push(branch),
  undo: {
    label: `delete ${branch} on origin`,
    run: () => source.deleteRemoteBranch(branch),
    byHand: () => [`git push origin --delete ${branch}`],
  },
});

/** Opens a pull request; undone by closing it, with a comment saying why. */
export const openPrStep = (
  { services: { codeHost: host } }: ReleaseContext,
  label: string,
  open: () => Promise<OpenPr>,
): Step => {
  let opened: OpenPr | null = null;
  return {
    label,
    run: async () => {
      opened = await open();
    },
    undo: {
      label: "close the pull request",
      run: async () => {
        if (opened) await host.closePr(opened, "The release stopped part way, so it closed this.");
      },
      byHand: () => (opened ? [host.closeLine?.(opened) ?? `close ${opened.url}`] : []),
    },
  };
};

interface PrPlan {
  branch: string;
  from: string;
  label: string;
  work: readonly Step[];
  title: string;
  body: string;
}

/**
 * Branches from `from`, runs `work` there, pushes the branch, opens its pull request and goes
 * back to `from`. The pull request, or null when a step failed and the run was undone.
 */
export const openPrSteps = async (
  context: ReleaseContext,
  { branch, from, label, work, title, body }: PrPlan,
): Promise<OpenPr | null> => {
  const { codeHost, sourceControl } = context.services;
  const { prLabels } = context.release;
  const created: { pr?: OpenPr } = {};
  const done = await runSteps(context, [
    branchStep(context, { branch, from }),
    ...work,
    pushStep(context, branch),
    openPrStep(context, label, async () => {
      created.pr = await codeHost.createPr({
        base: from,
        head: branch,
        title,
        body,
        ...(prLabels ? { labels: prLabels } : {}),
      });
      return created.pr;
    }),
    { label: `back to ${from}`, run: () => sourceControl.switchTo(from) },
  ]);
  return done && created.pr ? created.pr : null;
};

/** Switches to the default branch and pulls it: the release read again there, null when a step failed. */
export const pullDefault = async (
  context: ReleaseContext,
  from?: string,
): Promise<ReleaseContext | null> => {
  const { sourceControl } = context.services;
  const branch = from ?? (await sourceControl.defaultBranch());
  const pulled = await runSteps(context, [
    { label: `switch to ${branch}`, run: () => sourceControl.switchTo(branch) },
    { label: `pull ${branch}`, run: () => sourceControl.pull() },
  ]);
  if (!pulled) return null;
  return { ...context, release: await context.load() };
};
