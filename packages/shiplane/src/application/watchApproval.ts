import type { Environment } from "../domain/environment";
import type { ReleaseUnit } from "../domain/unit";
import type { DeployOutcome } from "../ports/code-host.port";
import type { ReleaseContext } from "./context";
import type { Finding, Settled } from "./settleDeploys";
import { elapsed } from "../domain/runProgress";
import { recordedPath } from "./readScope";
import { keyHints, paint } from "./say";
import {
  askPlatform,
  close,
  leftInProgress,
  lineOf,
  readDeploys,
  refusedOn,
} from "./settleDeploys";

/** How often the platform is asked while an upload waits for its approval. */
const POLL_MS = 20_000;

/** How many times it is asked before the approval is left to the next run: ten minutes. */
const LOOKS = 30;

/** The keys that stop waiting, leaving the approval to the next run. */
const LEAVE = ["q", "return", "ctrl-c"];

/** One upload a ship made that a person still approves, such as a version staged on npm. */
export interface Awaited {
  unit: ReleaseUnit;
  /** The tag shipped. */
  tag: string;
  /** What the person does, as the job said it. */
  approval: string;
}

/** An upload waited on, with its record and, once its platform said, how it ended. */
interface Row extends Awaited {
  record: ReturnType<typeof leftInProgress>[number];
  ended?: Settled;
  said: boolean;
}

/**
 * What the platform's answer means right after the upload: the commands ran, so a platform sure it
 * holds nothing of the version saw it refused. Nothing yet while it still waits, or cannot say.
 */
const ENDED: Partial<Record<Finding, { finding: Finding; outcome: DeployOutcome }>> = {
  deployed: { finding: "deployed", outcome: "success" },
  absent: { finding: "refused", outcome: "failure" },
  failed: { finding: "failed", outcome: "failure" },
};

/** Whether a ship waits for the approvals it asked for: the release says `watch: true`, at a terminal, off a runner. */
const waits = ({ options, release, prompter }: ReleaseContext) =>
  (options.watch ?? release.watch) === true && prompter.interactive && !options.ci;

/** The live block: a row per upload, what it waits for and for how long, then the key that leaves. */
const board = (context: ReleaseContext, rows: readonly Row[], since: Date) => {
  const time = paint("dim", elapsed(context.clock.now().getTime() - since.getTime()));
  const lines = rows.map(({ tag, approval, ended }) =>
    ended
      ? `  ${lineOf(context, ended)}`
      : `  ${paint("yellow", "◐")} ${tag}  ${paint("dim", approval)}  ${time}`,
  );
  const leave = rows.length > 1 ? "leave them to the next run" : "leave it to the next run";
  return [...lines, `  ${keyHints([{ key: "q", label: leave }])}`];
};

/** Asks the platform about each upload still waited on, and closes the record of one that ended. */
const look = async (context: ReleaseContext, rows: readonly Row[], environment: Environment) => {
  for (const row of rows.filter(({ ended }) => !ended)) {
    const { unit, record } = row;
    const platform = await askPlatform(context, unit, {
      version: record.version,
      environment,
    }).catch((): Finding => "unknown");
    const end = ENDED[platform];
    if (!end) continue;
    const why = end.finding === "refused" ? refusedOn(context, unit) : undefined;
    const closed = await close(context, record.latest, record.saved, end.outcome, why).catch(
      () => null,
    );
    if (!closed) continue;
    row.ended = { unit, saved: record.saved, environment, ...end };
  }
};

/** How an upload ended, said once in the feed, with its page when it is out. */
const sayEnded = (context: ReleaseContext, row: Row) => {
  row.said = true;
  if (!row.ended) return;
  const url = row.ended.outcome === "success" ? row.record.saved.details?.url : null;
  const page = url ? `  ${paint("cyan", url)}` : "";
  context.output.line(`  ${lineOf(context, row.ended)}${page}`);
};

/**
 * After a ship uploaded versions a person still approves, waits for those approvals when the release
 * says `watch: true`, at a terminal, off a runner: the platform is asked every 20 seconds for up to
 * ten minutes, and each record is closed as its platform says, a success once the version is out, a
 * failure once the platform is sure the upload is gone. q, Enter, Ctrl-C or the ten minutes leave
 * what still waits to the next run, said in one line each. Never waits where nobody is.
 */
export const watchApproval = async (
  context: ReleaseContext,
  awaited: readonly Awaited[],
  environment: Environment,
): Promise<void> => {
  if (awaited.length === 0 || !waits(context)) return;
  const { prompter, output, clock } = context;
  const deploys = await readDeploys(context, recordedPath(context.release)).catch(() => []);
  const left = leftInProgress(context, deploys, {
    environment,
    units: awaited.map(({ unit }) => unit),
  });
  // Only an upload this ship recorded can be waited on: its record is what gets closed.
  const rows: Row[] = awaited.flatMap((entry) => {
    const record = left.find(
      ({ unit, version }) => unit.name === entry.unit.name && version === entry.unit.version,
    );
    return record ? [{ ...entry, record, said: false }] : [];
  });
  if (rows.length === 0) return;
  const since = clock.now();
  for (let looks = 1; ; looks += 1) {
    const waited = Promise.all([look(context, rows, environment), clock.sleep(POLL_MS)]);
    const key = await prompter.follow(() => board(context, rows, since), waited, LEAVE);
    rows.filter((row) => row.ended && !row.said).forEach((row) => sayEnded(context, row));
    if (key !== null || rows.every(({ ended }) => ended) || looks >= LOOKS) break;
  }
  rows
    .filter(({ ended }) => !ended)
    .forEach(({ tag, approval }) =>
      output.line(
        `  ${paint("dim", "·")} ${tag} still waits for you: ${approval}. The next run closes its record.`,
      ),
    );
};
