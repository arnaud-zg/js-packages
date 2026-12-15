import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { PathView, StepRun, UnitView } from "./readUnits";
import { releasedAs } from "../domain/testVersion";
import { ago } from "../domain/words";
import { paint } from "./say";

const MARKS = {
  success: paint("green", "✓"),
  failed: paint("red", "✗"),
  "in-progress": paint("dim", "○"),
};
const NOTHING = "·";

interface Cell {
  version: string;
  shown: string;
  width: number;
}

const cellOf = (run: StepRun | undefined, now: Date): Cell => {
  if (!run) return { version: NOTHING, shown: "", width: 0 };
  const words = {
    success: run.at ? ago(new Date(run.at), now) : "",
    failed: `failed ${run.at ? ago(new Date(run.at), now) : ""}`.trim(),
    "in-progress": run.awaits ? "waits for you" : "running",
  }[run.status];
  return {
    version: run.version,
    shown: `${MARKS[run.status]} ${words}`.trimEnd(),
    width: words.length + (words ? 2 : 1),
  };
};

/** The version its users wait for, when no step before the last holds it yet. */
const waitingFor = ({ next, latest }: UnitView) => {
  if (next === null) return "";
  const seen = [...latest.values()].some(({ version }) => releasedAs(version) === next);
  return seen ? "" : `${next} waiting`;
};

/** A table of every unit: what each step of the path got last, then what still waits. */
export const pathTable = ({ clock }: Pick<ReleaseContext, "clock">, view: PathView): string[] => {
  const now = clock.now();
  const steps: readonly Environment[] = view.flow.path;
  const rows = view.units.map((unit) => ({
    unit: unit.unit,
    cells: steps.map((step) => cellOf(unit.latest.get(step), now)),
    waiting: waitingFor(unit),
  }));
  const name = Math.max(0, ...rows.map(({ unit }) => unit.length)) + 2;
  const columns = steps.map((step, index) => {
    const cells = rows.flatMap(({ cells: all }) => all[index] ?? []);
    const version = Math.max(1, ...cells.map((cell) => cell.version.length));
    const rest = Math.max(0, ...cells.map((cell) => cell.width));
    return { version, rest, width: Math.max(step.length, version + 2 + rest) + 3 };
  });
  const header = steps.map((step, index) => step.padEnd(columns[index]?.width ?? 0)).join("");
  return [
    paint("dim", `  ${" ".repeat(name)}${header}`.trimEnd()),
    ...rows.map(({ unit, cells, waiting }) => {
      const shown = cells.map((cell, index) => {
        const { version = 0, width = 0 } = columns[index] ?? {};
        const padding = Math.max(0, width - version - 2 - cell.width);
        return `${cell.version.padEnd(version)}  ${cell.shown}${" ".repeat(padding)}`;
      });
      return `  ${unit.padEnd(name)}${shown.join("")}${paint("yellow", waiting)}`.trimEnd();
    }),
  ];
};
