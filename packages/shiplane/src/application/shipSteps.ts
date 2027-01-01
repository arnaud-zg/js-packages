import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import { plural } from "../domain/words";
import { CodeAsked } from "./codeAsked";
import { fail, listed, onRunPage, paint, reasonOf } from "./say";
import { moduleOf } from "./targets";

/** What a step of a unit does: its `prepare` command, or shipping it. */
export type Stage = "prepare" | "ship";

/** One thing a ship runs: a job from this machine, or a workflow run dispatched. */
export interface ShipStep {
  label: string;
  run: () => Promise<unknown>;
  /** The tags left unshipped when it fails. */
  tags: string[];
  /** The unit it ships, or the units of a dispatched run, as a person reads them. */
  unit: string;
  stage: Stage;
}

export type Outcome = "success" | "failed" | "skipped";

/** How each unit went, in the order it shipped. */
export type Outcomes = Map<string, Record<Stage, Outcome>>;

/** A failed ship left its tag unshipped: the next run's first question offers it again. */
/**
 * How to run it again after `error`: `command`, with a fresh `--otp` when a one-time code stopped
 * it. What already went out is skipped on a rerun.
 */
export const sayRerun = ({ output }: ReleaseContext, command: string, error: unknown) => {
  const code = error instanceof CodeAsked;
  output.line(
    `  ${paint("bold", "Then:")} ${code ? "run it again with a fresh code from your authenticator app (it lasts about 30 seconds):" : "run it again; on the same commit, what already went out is skipped:"}`,
  );
  output.line(`    ${paint("cyan", code ? `${command} --otp <code>` : command)}`);
};

/** After a failed ship: its tags stay the release, so a rerun offers them again, never a delete. */
export const offerAgain = ({ output }: ReleaseContext, tags: readonly string[]) => {
  const one = tags.length === 1;
  const lines = [
    `${listed(tags)} ${one ? "stays" : "stay"} released: keep ${one ? "its tag" : "their tags"} and release notes, nothing needs deleting.`,
    `Run shiplane again: it offers ${listed(tags)} again`,
    `A fix to ${one ? "its" : "their"} own code needs a new version instead.`,
  ];
  lines.forEach((line) => output.line(`    ${paint("dim", line)}`));
};

/** On this machine: each step under its progress line, in order; the first failure stops the rest. */
const runInOrder = async (context: ReleaseContext, steps: readonly ShipStep[]) => {
  for (const [index, { label, run, tags }] of steps.entries()) {
    try {
      await context.progress.during(label, "working", run, { index, total: steps.length });
    } catch (error) {
      fail(context, `${label} failed`, `${reasonOf(error)}, nothing after it ran.`);
      if (error instanceof CodeAsked) sayRerun(context, "shiplane", error);
      offerAgain(context, tags);
      return false;
    }
  }
  return true;
};

/**
 * On a runner: every unit goes, each in its own log group. A failed step skips the rest of its
 * unit, never the next unit.
 */
const runEvery = async (
  context: ReleaseContext,
  steps: readonly ShipStep[],
  outcomes: Outcomes,
) => {
  const { output } = context;
  let open: string | undefined;
  for (const [index, { label, run, unit, stage }] of steps.entries()) {
    if (unit !== open) {
      if (open !== undefined) output.line("::endgroup::");
      output.line(`::group::${unit}`);
      open = unit;
    }
    const outcome = outcomes.get(unit) ?? { prepare: "skipped", ship: "skipped" };
    outcomes.set(unit, outcome);
    if (Object.values(outcome).includes("failed")) continue;
    try {
      await context.progress.during(label, "working", run, { index, total: steps.length });
      outcome[stage] = "success";
    } catch (error) {
      outcome[stage] = "failed";
      fail(context, `${label} failed`, `${reasonOf(error)}, the next unit still goes.`);
    }
  }
  if (open !== undefined) output.line("::endgroup::");
  return ![...outcomes.values()].some((outcome) => Object.values(outcome).includes("failed"));
};

/**
 * Runs a ship's steps. On a runner (`options.ci`) every unit goes and `outcomes` records how; on
 * this machine the first failure stops the rest. False when one failed.
 */
export const runShipSteps = (
  context: ReleaseContext,
  steps: readonly ShipStep[],
  outcomes: Outcomes = new Map(),
) => (context.options.ci ? runEvery(context, steps, outcomes) : runInOrder(context, steps));

/** Text kept on one table cell. */
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows]
    .map((row) => `| ${row.map(cell).join(" | ")} |`)
    .join("\n");

/** The runner's run page, when it has one: GitHub Actions names it in `GITHUB_STEP_SUMMARY`. */
const summaryFile = (context: ReleaseContext) =>
  context.options.ci ? context.shell.env("GITHUB_STEP_SUMMARY") : undefined;

/** Adds a titled table to the run page, when the runner has one. */
const writeSection = (context: ReleaseContext, title: string, head: string[], rows: string[][]) => {
  const file = summaryFile(context);
  if (file)
    context.files.append(
      file,
      `### ${title}

${table(head, rows)}

`,
    );
};

/** Rows as plain-text columns, for where Markdown does not render, such as a notice. */
const columns = (rows: string[][]) => {
  const widths =
    rows[0]?.map((_, at) => Math.max(...rows.map((row) => row[at]?.length ?? 0))) ?? [];
  return rows
    .map((row) =>
      row
        .map((text, at) => text.padEnd(widths[at] ?? 0))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
};

/**
 * On a runner's run page: each unit about to ship, in release order. A notice shows it from the
 * start; the table on the summary shows only once the step ends.
 */
export const writePlan = (
  context: ReleaseContext,
  environment: Environment,
  units: ReadonlySet<string>,
) => {
  if (!summaryFile(context)) return;
  const head = ["Unit", "Target", "Version"];
  const rows = context.release.units
    .filter(({ name }) => units.has(name))
    .map((unit) => [unit.name, moduleOf(context, unit)?.provider ?? "", unit.version]);
  onRunPage(context, "notice", {
    title: `Ships to ${environment} (${rows.length})`,
    lines: [columns([head, ...rows])],
  });
  writeSection(context, `Ship to ${environment}`, ["Unit", "Target", "Version"], rows);
};

/** On a runner's run page, from the start: a warning, such as a unit left for a later run. */
export const writeWarning = (context: ReleaseContext, title: string, lines: readonly string[]) => {
  if (summaryFile(context)) onRunPage(context, "warning", { title, lines });
};

/** A unit a run leaves as it is, with why: in the log, and on the run page. */
export const sayLeft = (context: ReleaseContext, unit: string, why: string) => {
  context.output.line(`  ${paint("dim", "·")} ${unit}  ${paint("dim", why)}`);
  writeWarning(context, `${unit} did not ship`, [why]);
};

/**
 * On a runner's run page: how each unit's prepare and ship went, and where to open those that are
 * out. `pages` holds each unit's address; a notice lists them above the logs.
 */
export const writeResult = (
  context: ReleaseContext,
  environment: Environment,
  outcomes: Outcomes,
  pages: ReadonlyMap<string, string>,
) => {
  const open = [...outcomes].flatMap(([unit, { ship }]) => {
    const page = pages.get(unit);
    return ship === "success" && page ? [[unit, page]] : [];
  });
  const opens = new Map(open.map(([unit = "", page = ""]) => [unit, page]));
  const rows = [...outcomes].map(([unit, { prepare, ship }]) => [
    unit,
    prepare,
    ship,
    ...(open.length > 0 ? [opens.get(unit) ?? ""] : []),
  ]);
  writeSection(
    context,
    "Result",
    ["Unit", "Prepare", "Ship", ...(open.length > 0 ? ["Open"] : [])],
    rows,
  );
  if (!summaryFile(context) || open.length === 0) return;
  onRunPage(context, "notice", {
    title: `Open on ${environment} (${open.length})`,
    lines: [columns(open)],
  });
};
