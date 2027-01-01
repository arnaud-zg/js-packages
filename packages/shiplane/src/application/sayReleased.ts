import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { PathView, StepRun, UnitView } from "./readUnits";
import { atStep } from "./atStep";
import { recordedPath } from "./readScope";
import { shipsTo } from "./readUnits";
import { listed, paint } from "./say";
import { readDeploys } from "./settleDeploys";
import { checkout, decideContext, unitTarget } from "./targets";

/** Names listed up to here; past it, the first and how many more. */
const NAMED = 3;

/** What a step got of a unit since the run began. */
export interface ShippedUnit {
  view: UnitView;
  step: Environment;
  run: StepRun;
}

/**
 * What these steps got since `view` was read, as the deploy records tell: each unit's newest ship,
 * when it is not the one it had then. Empty when the records cannot be read.
 */
export const shippedSince = async (
  context: ReleaseContext,
  { units }: PathView,
  steps: readonly Environment[],
): Promise<ShippedUnit[]> => {
  const deploys = await readDeploys(context, recordedPath(context.release)).catch(() => []);
  return steps.flatMap((step) =>
    units.flatMap((view) => {
      const [run] = shipsTo(context, deploys, { unit: view.source, step });
      const before = view.latest.get(step);
      if (!run || (run.version === before?.version && run.at === before.at)) return [];
      return [{ view, step, run }];
    }),
  );
};

/** How to get the units: `npm i sdk@rc` for the packages, then the address of each app that has one. */
const getThem = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  { step, users }: { step: Environment; users: boolean },
) => {
  const at = await checkout(context);
  const stepContext = atStep(context, step);
  const names: string[] = [];
  const addresses: string[] = [];
  for (const { source } of units) {
    const target = unitTarget(stepContext, { unit: source, environment: step, ...at });
    if (!target) continue;
    const decide = decideContext(stepContext);
    const name = target.module.publishedName?.(decide, target.input);
    const url = name ? undefined : target.module.page?.(decide, target.input)?.url;
    if (name) names.push(`${name}${users ? "" : `@${step}`}`);
    if (url) addresses.push(url);
  }
  const shown = names.length > NAMED ? names.slice(0, 1) : names;
  return [
    ...(shown.length > 0 ? [`npm i ${shown.join(" ")}`] : []),
    ...addresses.slice(0, NAMED),
  ].join("  ");
};

/** `sdk`, `api and sdk`, `shiplane and 8 more`. */
const namesOf = (units: readonly UnitView[]) => {
  const names = units.map(({ unit }) => unit);
  return names.length > NAMED ? `${names[0] ?? ""} and ${names.length - 1} more` : listed(names);
};

/**
 * The end of a run: each step with the version it got, the units on it and how to get them. One
 * not out yet says what it waits for; a failed one was said already.
 */
export const sayReleased = async (
  context: ReleaseContext,
  shipped: readonly ShippedUnit[],
  last: Environment,
) => {
  const groups = new Map<string, ShippedUnit[]>();
  for (const entry of shipped.filter(({ run }) => run.status !== "failed")) {
    const { step, run } = entry;
    const key = [step, run.version, run.status, run.awaits ?? ""].join("\n");
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const rows = await Promise.all(
    [...groups.values()].flatMap((entries) => {
      const [first] = entries;
      if (!first) return [];
      const { step, run } = first;
      const units = entries.map(({ view }) => view);
      const row = async () => ({
        step,
        version: run.version,
        names: namesOf(units),
        out: run.status === "success",
        then:
          run.status === "success"
            ? paint("cyan", await getThem(context, units, { step, users: step === last }))
            : paint("dim", run.awaits ? `waits for you: ${run.awaits}` : "pending"),
      });
      return [row()];
    }),
  );
  if (rows.length === 0) return;
  const width = (of: (row: (typeof rows)[number]) => string) =>
    Math.max(...rows.map((row) => of(row).length));
  const [steps, versions, names] = [
    width(({ step }) => step),
    width(({ version }) => version),
    width((row) => row.names),
  ];
  context.output.line();
  rows.forEach((row) => {
    const mark = row.out ? paint("green", "✓") : paint("yellow", "◐");
    const cells = `${row.step.padEnd(steps)}  ${row.version.padEnd(versions)}  ${row.names.padEnd(names)}`;
    context.output.line(`  ${mark} ${cells}  ${row.then}`.trimEnd());
  });
  context.output.line();
};
