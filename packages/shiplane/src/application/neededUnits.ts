import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { PathView, UnitView } from "./readUnits";
import { namedVersion } from "../domain/namedVersion";
import { moveTo, readyFor } from "../domain/nextMove";
import { fail, listed } from "./say";
import { moduleOf } from "./targets";

/** A version that units going to a step depend on, and that is not there yet. */
export interface Needed {
  unit: UnitView;
  version: string;
  /** The units that use it, directly or through other packages. */
  by: readonly string[];
}

/** Every package one uses, directly or through others, as `package.json` says. */
export const usedBy = (name: string, dependencies: Record<string, string[]>) => {
  const used = new Set([name]);
  // What is added while the set is read is visited too.
  used.forEach((other) => dependencies[other]?.forEach((dependency) => used.add(dependency)));
  return used;
};

/** The versions `units` need at `step`: merged or ready, able to go there now, and not among them. */
export const neededBy = async (
  context: ReleaseContext,
  view: PathView,
  { units, step }: { units: readonly UnitView[]; step: Environment },
): Promise<Needed[]> => {
  const dependencies = await context.services.versioning.dependencies();
  const uses = units.map(({ unit, source }) => ({
    unit,
    used: usedBy(source.packageName, dependencies),
  }));
  return view.units.flatMap((unit) => {
    // A version main still has to make waits for its own release: users have the one before.
    const version =
      readyFor(unit, step)?.version ?? (unit.next === unit.source.version ? unit.next : null);
    const by = uses.filter(({ used }) => used.has(unit.source.packageName));
    const named = units.some((other) => other.unit === unit.unit);
    if (version === null || named || by.length === 0) return [];
    if (moveTo([unit], view.flow, step).units.length === 0) return [];
    return [{ unit, version, by: by.map((user) => user.unit) }];
  });
};

/**
 * Whether the units a person named hold all they depend on: false, said with the full list, when
 * one is missing. The list is theirs, so nothing is added to it. A run ships to one destination:
 * there, only the units that can join it count.
 */
export const namesAllNeeded = async (
  context: ReleaseContext,
  view: PathView,
  {
    units,
    step,
    names,
  }: { units: readonly UnitView[]; step: Environment; names: readonly string[] },
): Promise<boolean> => {
  const { ci } = context.options;
  const providerOf = ({ source }: UnitView) => moduleOf(context, source)?.provider;
  const here = new Set(units.map(providerOf));
  const named = new Set(names.map((name) => namedVersion(name).unit));
  const needed = (await neededBy(context, view, { units, step })).filter(
    ({ unit }) => !named.has(unit.unit) && (!ci || here.has(providerOf(unit))),
  );
  if (needed.length === 0) return true;
  const users = [...new Set(needed.flatMap(({ by }) => by))];
  const all = [...names, ...needed.map(({ unit }) => unit.unit)].join(" ");
  fail(
    context,
    `Name ${listed(needed.map(({ unit }) => unit.unit))} too`,
    `${listed(users)} ${users.length === 1 ? "depends" : "depend"} on ${listed(needed.map(({ unit, version }) => `${unit.unit} ${version}`))}, not on ${step} yet.`,
    [ci ? `units: ${all}` : `pnpm shiplane promote ${all}`],
  );
  return false;
};
