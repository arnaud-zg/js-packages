import type { PipelineRun, RunDetail, StepState } from "../ports/ci-pipeline.port";
import type { ReleaseContext } from "./context";
import { reachesUsers } from "../domain/environment";
import { elapsed, runProgress } from "../domain/runProgress";
import { plural } from "../domain/words";
import { ciLabel } from "./askPath";
import { keyHints, link, paint, reasonOf } from "./say";
import { offerAgain } from "./shipSteps";
import { flowOf } from "./targets";

/** How often the pipeline is read while runs go on. */
const POLL_MS = 5_000;

/** Reads of the started runs before a run not listed yet is given up on. */
const LOOKS = 5;

/** The keys that stop following, leaving the runs to go on. */
const LEAVE = ["q", "return", "ctrl-c"];

/** The keys that pick a run, show its steps and open its page. */
const KEYS = [...LEAVE, "up", "down", "d", "o", "c"];

/** The lines of a failed run's log said under it. */
const LOG_LINES = 20;

/** Which run is picked, and whether its steps show under it. */
interface View {
  picked: number;
  steps: boolean;
}

/** One run a ship dispatched: what it ships and where, and the run once the pipeline listed it. */
export interface StartedRun {
  /** What it ships, short. */
  name: string;
  /** The tags left unshipped when it fails. */
  tags: readonly string[];
  environment?: string;
  since: Date;
  run?: PipelineRun;
}

/** A run followed, and where it is. */
interface Row extends StartedRun {
  detail?: RunDetail;
  /** When it was seen to end, for its time. */
  endedAt?: Date;
  /** Said in the feed once it ended. */
  said: boolean;
}

const ended = ({ detail }: Row) => detail !== undefined && detail.state !== "running";

/** One row of the live block: its mark, what it ships, how far, what runs now, its time. */
const rowLine = (row: Row, width: number, now: Date): string => {
  const time = paint("dim", elapsed((row.endedAt ?? now).getTime() - row.since.getTime()));
  const name = link(row.name.padEnd(width), row.run?.url);
  if (!row.run || !row.detail) return `  ${paint("dim", "·")} ${name}  ${paint("dim", "queued")}`;
  const { done, total, now: going, failedAt } = runProgress(row.detail.jobs);
  const steps = paint("dim", `${done}/${total}`.padStart(5));
  if (row.detail.state === "succeeded") {
    return `  ${paint("green", "✓")} ${name}  ${steps}  ${paint("green", "succeeded")}  ${time}`;
  }
  if (row.detail.state === "cancelled") {
    return `  ${paint("dim", "■")} ${name}  ${steps}  ${paint("dim", "cancelled")}  ${time}`;
  }
  if (row.detail.state === "failed") {
    const where = failedAt ? `failed at ${failedAt}` : "failed";
    return `  ${paint("red", "✗")} ${name}  ${steps}  ${paint("red", where)}  ${time}`;
  }
  return `  ${paint("yellow", "◐")} ${name}  ${steps}  ${going ?? "starting"}  ${time}`;
};

const MARKS: Record<StepState, string> = {
  succeeded: paint("green", "✓"),
  failed: paint("red", "✗"),
  running: paint("yellow", "◐"),
  skipped: paint("dim", "–"),
  waiting: paint("dim", "·"),
};

/** A run's jobs, a line each, with every step marked: shown under the picked run. */
const stepLines = ({ detail }: Row) =>
  !detail || detail.jobs.length === 0
    ? [`      ${paint("dim", "no steps yet")}`]
    : detail.jobs.map(
        ({ name, steps }) =>
          `      ${paint("bold", name)}  ${steps.map((step) => `${MARKS[step.state]} ${step.name}`).join("   ")}`,
      );

/** The live block: what is followed, the keys, then a row per run, the picked one marked. */
const board = (context: ReleaseContext, rows: readonly Row[], view: View) => {
  const width = Math.max(...rows.map(({ name }) => name.length));
  const now = context.clock.now();
  const hints = [
    ...(rows.length > 1 ? [{ key: "↑↓", label: "pick" }] : []),
    { key: "d", label: view.steps ? "hide steps" : "steps" },
    ...(context.services.ciPipeline.openRun ? [{ key: "o", label: "open" }] : []),
    ...(context.services.ciPipeline.cancelRun ? [{ key: "c", label: "cancel" }] : []),
    { key: "q", label: rows.length > 1 ? "leave them running" : "leave it running" },
  ];
  const runs = rows.flatMap((row, index) => {
    const line = rowLine(row, width, now);
    if (index !== view.picked || rows.length < 2) {
      return [line, ...(index === view.picked && view.steps ? stepLines(row) : [])];
    }
    return [`${paint("cyan", "›")}${line.slice(1)}`, ...(view.steps ? stepLines(row) : [])];
  });
  const keys = `  ${keyHints(hints)}`;
  // One run says itself in its row, its keys under it; several get a title, then their keys.
  if (rows.length === 1) return [...runs, keys];
  const title = `  ${paint("bold", `Following ${plural(rows.length, "run")} on ${ciLabel(context.services.ciPipeline)}`)}`;
  return [title, keys, "", ...runs];
};

/** How a run ended, said once in the feed, with its time and its page; a failed one with its log. */
const sayEnded = async (context: ReleaseContext, row: Row) => {
  row.said = true;
  const time = elapsed((row.endedAt ?? row.since).getTime() - row.since.getTime());
  const page = row.run?.url ? `  ${paint("cyan", row.run.url)}` : "";
  if (row.detail?.state === "succeeded") {
    context.progress.say(
      "happy",
      `${paint(["bold", "green"], "✓")} ${row.name} succeeded  ${paint("dim", time)}${page}`,
    );
    return;
  }
  if (row.detail?.state === "cancelled") {
    context.progress.say(
      "worried",
      `${paint(["bold", "dim"], "■")} ${row.name} cancelled  ${paint("dim", time)}${page}`,
    );
    return;
  }
  const failedAt = row.detail ? runProgress(row.detail.jobs).failedAt : undefined;
  const where = failedAt ? `failed at ${failedAt}` : "did not succeed";
  context.progress.say(
    "worried",
    `${paint(["bold", "red"], "✗")} ${row.name} ${where}  ${paint("dim", time)}${page}`,
  );
  const { failedLog } = context.services.ciPipeline;
  if (!failedLog || !row.run) return;
  const log = await failedLog(row.run).catch((): string[] => []);
  log.slice(-LOG_LINES).forEach((line) => context.output.line(`    ${paint("dim", "│")} ${line}`));
};

/**
 * Stops the picked run once the person says so: where users are, by typing the environment's name,
 * as before a ship. The next read says it cancelled.
 */
const cancel = async (context: ReleaseContext, row: Row) => {
  const { cancelRun } = context.services.ciPipeline;
  if (!cancelRun || !row.run || ended(row)) return;
  const { prompter, output } = context;
  const { environment } = row;
  const sure =
    environment !== undefined && reachesUsers(flowOf(context), environment)
      ? await prompter.typed(`Type "${environment}" to cancel ${row.name}'s run:`, environment)
      : await prompter.confirm(
          `Cancel ${row.name}'s run${environment === undefined ? "" : ` on ${environment}`}?`,
          false,
        );
  if (!sure) return;
  await cancelRun(row.run).catch((error: unknown) =>
    output.line(
      `  ${paint("yellow", "!")} ${row.name} not cancelled  ${paint("dim", reasonOf(error))}`,
    ),
  );
};

/** What a key does to the view, or to the picked run. */
const press = async (
  context: ReleaseContext,
  key: string,
  { rows, view }: { rows: readonly Row[]; view: View },
) => {
  if (key === "up") view.picked = Math.max(0, view.picked - 1);
  if (key === "down") view.picked = Math.min(rows.length - 1, view.picked + 1);
  if (key === "d") view.steps = !view.steps;
  const run = rows[view.picked]?.run;
  const { openRun } = context.services.ciPipeline;
  if (key === "o" && run && openRun) await openRun(run).catch(() => undefined);
  const row = rows[view.picked];
  if (key === "c" && row) await cancel(context, row);
};

/** The command to follow each run later, or to list the latest when the pipeline has none. */
const printFollowLines = ({ services, output }: ReleaseContext, runs: readonly PipelineRun[]) => {
  const { watchLine, runsLine } = services.ciPipeline;
  const lines = watchLine && runs.length > 0 ? runs.map(watchLine) : runsLine ? [runsLine] : [];
  lines.forEach((line) => output.line(`    ${paint("cyan", line)}`));
};

/** Whether the runs a ship starts are followed. Said once wins: the flag, then the config. */
const follows = ({ services, prompter, options, release }: ReleaseContext) =>
  Boolean(services.ciPipeline.startedRuns && services.ciPipeline.runDetail) &&
  !options.ci &&
  // Else a terminal or --yes follows.
  (options.watch ?? release.watch ?? (prompter.interactive || options.yes));

/** Gives each run not matched yet its run, in the order dispatched, never one in `known`. */
const matchRuns = async (
  { services }: ReleaseContext,
  runs: readonly StartedRun[],
  known: readonly StartedRun[] = runs,
) => {
  const missing = runs.filter(({ run }) => !run);
  const [first] = missing;
  if (!first) return;
  const { startedRuns, shipWorkflow } = services.ciPipeline;
  const taken = new Set(known.flatMap(({ run }) => run?.id ?? []));
  const listed = (await startedRuns?.(shipWorkflow, first.since).catch(() => [])) ?? [];
  const found = listed.filter(({ id }) => !taken.has(id)).slice(-missing.length);
  missing.forEach((each, index) => {
    each.run = found[index];
  });
};

/**
 * Keeps the runs a ship just started in `held`, to follow with those of the steps still to ship:
 * each is said with its page. Found now, before another dispatch could be taken for one of them.
 */
export const holdRuns = async (
  context: ReleaseContext,
  started: readonly StartedRun[],
  held: StartedRun[],
) => {
  if (!follows(context)) {
    printFollowLines(context, []);
    return;
  }
  const known = [...held, ...started];
  const find = async () => {
    for (let look = 1; look <= LOOKS; look += 1) {
      await matchRuns(context, started, known);
      if (started.every(({ run }) => run) || look === LOOKS) break;
      await context.clock.sleep(POLL_MS);
    }
  };
  const label = ciLabel(context.services.ciPipeline);
  await context.progress.during(
    `Finding ${plural(started.length, "run")} on ${label}`,
    "thinking",
    find,
  );
  started.forEach(({ name, run }) =>
    context.output.line(`  ${paint("dim", "·")} ${name} started  ${paint("cyan", run?.url ?? "")}`),
  );
  held.push(...started);
};

/**
 * After a ship dispatched `started`, a run each in the order dispatched, follows them all
 * at once, a row each, until they end: `--watch`/`--no-watch` say whether for this run, else the
 * config's `watch`, else it follows in a terminal or with `--yes`. Each run is said in the feed as it
 * ends. q, Enter or Ctrl-C stop following, and each run still going gets its page and the command to
 * follow it; c cancels the picked run once the person says so. False when a run followed failed or
 * was cancelled, its tags said to be offered again.
 */
export const watchRuns = async (context: ReleaseContext, started: readonly StartedRun[]) => {
  const { ciPipeline } = context.services;
  const { prompter, output, clock } = context;
  const { runDetail } = ciPipeline;
  if (!runDetail || !follows(context) || started.length === 0) {
    printFollowLines(context, []);
    return true;
  }
  const rows: Row[] = started.map((run) => ({ ...run, said: false }));
  let looks = 0;
  /** Lists the runs not matched yet, then reads every one still going. */
  const read = async () => {
    if (rows.some(({ run }) => !run)) {
      looks += 1;
      await matchRuns(context, rows);
    }
    await Promise.all(
      rows.map(async (row) => {
        if (!row.run || ended(row)) return;
        // A run that cannot be read counts as still going: the next read may.
        const detail = await runDetail(row.run).catch(() => null);
        if (!detail) return;
        row.detail = detail;
        if (ended(row)) row.endedAt = detail.endedAt ?? clock.now();
      }),
    );
  };
  const view: View = { picked: 0, steps: false };
  let reading: Promise<void> | undefined;
  for (;;) {
    reading ??= read().finally(() => {
      reading = undefined;
    });
    const waited = Promise.all([reading, clock.sleep(POLL_MS)]);
    const key = await prompter.follow(() => board(context, rows, view), waited, KEYS);
    for (const row of rows.filter((each) => ended(each) && !each.said)) {
      await sayEnded(context, row);
    }
    if (key !== null && LEAVE.includes(key)) break;
    if (key !== null) await press(context, key, { rows, view });
    if (rows.every((row) => ended(row) || (!row.run && looks >= LOOKS))) break;
  }
  const unseen = rows.filter(({ run }) => !run);
  if (unseen.length === rows.length) {
    output.line(paint("dim", `  ${ciLabel(ciPipeline)} shows no run yet: follow it later.`));
    printFollowLines(context, []);
    return true;
  }
  const going = rows.filter((row) => row.run && !ended(row));
  going.forEach(({ name, run }) =>
    output.line(`  ${paint("dim", "·")} ${name} still running  ${paint("cyan", run?.url ?? "")}`),
  );
  if (going.length > 0)
    printFollowLines(
      context,
      going.flatMap(({ run }) => (run ? [run] : [])),
    );
  if (unseen.length > 0) printFollowLines(context, []);
  const lost = rows.filter(
    ({ detail }) => detail?.state === "failed" || detail?.state === "cancelled",
  );
  if (lost.length > 0)
    offerAgain(
      context,
      lost.flatMap(({ tags }) => tags),
    );
  return lost.length === 0;
};
