import type { PipelineRun, RunState } from "../ports/ci-pipeline.port";
import type { ReleaseContext } from "./context";
import { plural } from "../domain/words";
import { ciLabel } from "./askPath";
import { paint } from "./say";

/** How often, and how long apart, the pipeline is asked for the runs a dispatch started. */
const LOOKS = 5;
const LOOK_APART_MS = 2_000;

/** The runs `count` dispatches started since `since`; fewer when the pipeline is slow to show them. */
const findRuns = async (
  context: ReleaseContext,
  find: NonNullable<ReleaseContext["services"]["ciPipeline"]["startedRuns"]>,
  { workflow, since, count }: { workflow: string; since: Date; count: number },
) => {
  let runs: PipelineRun[] = [];
  for (let look = 0; look < LOOKS; look += 1) {
    if (look > 0) await context.clock.sleep(LOOK_APART_MS);
    runs = await find(workflow, since).catch(() => []);
    if (runs.length >= count) break;
  }
  return runs.slice(-count);
};

/** The command to follow each run later, or to list the latest when the pipeline has none. */
const printFollowLines = ({ services, output }: ReleaseContext, runs: readonly PipelineRun[]) => {
  const { watchLine, runsLine } = services.ciPipeline;
  const lines = watchLine && runs.length > 0 ? runs.map(watchLine) : runsLine ? [runsLine] : [];
  lines.forEach((line) => output.line(`    ${paint("cyan", line)}`));
};

/** How often a run still going is read again. */
const POLL_MS = 5_000;

/** The key that stops following, leaving the runs to go on. */
const STOP = "return";

/** How a run ended, said once; its page with a failure. */
const sayEnded = (context: ReleaseContext, run: PipelineRun, state: RunState) => {
  if (state === "succeeded") {
    context.progress.say("happy", `${paint(["bold", "green"], "✓")} ${run.title} succeeded.`);
    return;
  }
  const where = run.url ? `: ${run.url}` : "";
  context.progress.say(
    "worried",
    `${paint(["bold", "red"], "✗")} ${run.title} did not succeed${where}`,
  );
};

/**
 * After a ship dispatched `count` runs of `workflow` since `since`, follows them all at once until
 * they end, each said as it ends: `--watch`/`--no-watch` say whether for this run, else the config's
 * `watch`, else it follows in a terminal or with `--yes`. Enter stops following; a run not seen to end
 * gets the command to follow it. False when a run followed failed.
 */
export const watchRuns = async (
  context: ReleaseContext,
  started: { workflow: string; since: Date; count: number },
) => {
  const { ciPipeline } = context.services;
  const { prompter, options, release } = context;
  const { startedRuns, runState } = ciPipeline;
  // Said once wins: the flag for this run, then the config; else a terminal or --yes follows.
  const wanted = options.watch ?? release.watch ?? (prompter.interactive || options.yes);
  if (!startedRuns || !runState || !wanted || options.ci) {
    printFollowLines(context, []);
    return true;
  }
  const label = ciLabel(ciPipeline);
  const runs = await context.progress.during(
    `find the ${started.count === 1 ? "run" : plural(started.count, "run")} ${label} started`,
    "waiting",
    () => findRuns(context, startedRuns, started),
  );
  if (runs.length === 0) {
    context.output.line(paint("dim", `  ${label} shows no run yet: follow it later.`));
    printFollowLines(context, []);
    return true;
  }
  let going = runs;
  let ok = true;
  while (going.length > 0) {
    // A state that cannot be read counts as still going: the next read may.
    const states = await Promise.all(
      going.map((run) => runState(run).catch((): RunState => "running")),
    );
    going.forEach((run, index) => {
      const state = states[index] ?? "running";
      if (state === "running") return;
      sayEnded(context, run, state);
      ok = ok && state === "succeeded";
    });
    going = going.filter((_, index) => (states[index] ?? "running") === "running");
    if (going.length === 0) break;
    const waiting = `${plural(going.length, "run")} going on ${label} · Enter to stop watching`;
    if ((await prompter.waitForKey(waiting, POLL_MS, [STOP])) === STOP) break;
  }
  if (going.length > 0) printFollowLines(context, going);
  return ok;
};
