import type { PipelineRun, RunDetail } from "../ports/ci-pipeline.port";
import type { ReleaseContext } from "./context";
import { elapsed, runProgress } from "../domain/runProgress";
import { plural } from "../domain/words";
import { ciLabel } from "./askPath";
import { keyHints, link, paint } from "./say";

/** How often the pipeline is read while runs go on. */
const POLL_MS = 5_000;

/** Reads of the started runs before a run not listed yet is given up on. */
const LOOKS = 5;

/** The keys that stop following, leaving the runs to go on. */
const LEAVE = ["q", "return", "ctrl-c"];

/** One run a ship dispatched: what it ships, and once listed, the run and where it is. */
interface Row {
  name: string;
  run?: PipelineRun;
  detail?: RunDetail;
  /** When it was seen to end, for its time. */
  endedAt?: Date;
  /** Said in the feed once it ended. */
  said: boolean;
}

const ended = ({ detail }: Row) => detail !== undefined && detail.state !== "running";

/** One row of the live block: its mark, what it ships, how far, what runs now, its time. */
const rowLine = (row: Row, width: number, now: Date, since: Date) => {
  const time = paint("dim", elapsed((row.endedAt ?? now).getTime() - since.getTime()));
  const name = link(row.name.padEnd(width), row.run?.url);
  if (!row.run || !row.detail) return `  ${paint("dim", "·")} ${name}  ${paint("dim", "queued")}`;
  const { done, total, now: going, failedAt } = runProgress(row.detail.jobs);
  const steps = paint("dim", `${done}/${total}`.padStart(5));
  if (row.detail.state === "succeeded") {
    return `  ${paint("green", "✓")} ${name}  ${steps}  ${paint("green", "succeeded")}  ${time}`;
  }
  if (row.detail.state === "failed") {
    const where = failedAt ? `failed at ${failedAt}` : "failed";
    return `  ${paint("red", "✗")} ${name}  ${steps}  ${paint("red", where)}  ${time}`;
  }
  return `  ${paint("yellow", "◐")} ${name}  ${steps}  ${going ?? "starting"}  ${time}`;
};

/** The live block: what is followed, the keys, then a row per run. */
const board = (context: ReleaseContext, rows: readonly Row[], since: Date) => {
  const width = Math.max(...rows.map(({ name }) => name.length));
  const now = context.clock.now();
  return [
    `  ${paint("bold", `Following ${plural(rows.length, "run")} on ${ciLabel(context.services.ciPipeline)}`)}`,
    `  ${keyHints([{ key: "q", label: "leave them running" }])}`,
    "",
    ...rows.map((row) => rowLine(row, width, now, since)),
  ];
};

/** How a run ended, said once in the feed, with its time and its page. */
const sayEnded = (context: ReleaseContext, row: Row, since: Date) => {
  row.said = true;
  const time = elapsed((row.endedAt ?? since).getTime() - since.getTime());
  const page = row.run?.url ? `  ${paint("cyan", row.run.url)}` : "";
  if (row.detail?.state === "succeeded") {
    context.progress.say(
      "happy",
      `${paint(["bold", "green"], "✓")} ${row.name} succeeded  ${paint("dim", time)}${page}`,
    );
    return;
  }
  const failedAt = row.detail ? runProgress(row.detail.jobs).failedAt : undefined;
  const where = failedAt ? `failed at ${failedAt}` : "did not succeed";
  context.progress.say(
    "worried",
    `${paint(["bold", "red"], "✗")} ${row.name} ${where}  ${paint("dim", time)}${page}`,
  );
};

/** The command to follow each run later, or to list the latest when the pipeline has none. */
const printFollowLines = ({ services, output }: ReleaseContext, runs: readonly PipelineRun[]) => {
  const { watchLine, runsLine } = services.ciPipeline;
  const lines = watchLine && runs.length > 0 ? runs.map(watchLine) : runsLine ? [runsLine] : [];
  lines.forEach((line) => output.line(`    ${paint("cyan", line)}`));
};

/**
 * After a ship dispatched a run per name in `names` on `workflow` since `since`, follows them all
 * at once, a row each, until they end: `--watch`/`--no-watch` say whether for this run, else the
 * config's `watch`, else it follows in a terminal or with `--yes`. Each run is said in the feed as it
 * ends. q, Enter or Ctrl-C stop following, and each run still going gets its page and the command to
 * follow it. False when a run followed failed.
 */
export const watchRuns = async (
  context: ReleaseContext,
  started: { workflow: string; since: Date; names: readonly string[] },
) => {
  const { ciPipeline } = context.services;
  const { prompter, options, release, output, clock } = context;
  const { startedRuns, runDetail } = ciPipeline;
  // Said once wins: the flag for this run, then the config; else a terminal or --yes follows.
  const wanted = options.watch ?? release.watch ?? (prompter.interactive || options.yes);
  if (!startedRuns || !runDetail || !wanted || options.ci || started.names.length === 0) {
    printFollowLines(context, []);
    return true;
  }
  const rows: Row[] = started.names.map((name) => ({ name, said: false }));
  let looks = 0;
  /** Lists the runs not matched yet, in the order dispatched, then reads every one still going. */
  const read = async () => {
    if (rows.some(({ run }) => !run)) {
      looks += 1;
      const runs = await startedRuns(started.workflow, started.since).catch(() => []);
      runs.slice(-rows.length).forEach((run, index) => {
        const row = rows[index];
        if (row && !row.run) row.run = run;
      });
    }
    await Promise.all(
      rows.map(async (row) => {
        if (!row.run || ended(row)) return;
        // A run that cannot be read counts as still going: the next read may.
        const detail = await runDetail(row.run).catch(() => null);
        if (!detail) return;
        row.detail = detail;
        if (ended(row)) row.endedAt = clock.now();
      }),
    );
  };
  let reading: Promise<void> | undefined;
  for (;;) {
    reading ??= read().finally(() => {
      reading = undefined;
    });
    const waited = Promise.all([reading, clock.sleep(POLL_MS)]);
    const key = await prompter.follow(() => board(context, rows, started.since), waited, [
      ...LEAVE,
    ]);
    rows
      .filter((row) => ended(row) && !row.said)
      .forEach((row) => sayEnded(context, row, started.since));
    if (key !== null && LEAVE.includes(key)) break;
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
  return rows.every(({ detail }) => detail?.state !== "failed");
};
