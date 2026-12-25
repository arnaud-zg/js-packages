import type { StatusPlan, UnitRef } from "./changes";
import { moves } from "./changes";

/** A unit that goes out with the picked ones without being picked, and why. */
export interface Companion {
  /** The unit's name. */
  app: string;
  version: string;
  /** The picked units it goes with. */
  with: string[];
  /** Why, as a person reads it. */
  why: string;
}

/** The shortest chain of moving packages from `from` to one a changeset names, breadth first. */
const chainTo = (
  from: string,
  dependencies: Record<string, string[]>,
  moving: ReadonlySet<string>,
  named: ReadonlySet<string>,
): string[] => {
  const seen = new Set<string>();
  let paths = [[from]];
  while (paths.length > 0) {
    const next: string[][] = [];
    for (const path of paths) {
      const last = path[path.length - 1] ?? from;
      for (const dependency of dependencies[last] ?? []) {
        if (!moving.has(dependency) || seen.has(dependency)) continue;
        seen.add(dependency);
        const chain = [...path, dependency];
        if (named.has(dependency)) return chain.slice(1);
        next.push(chain);
      }
    }
    paths = next;
  }
  return [];
};

/**
 * The first environment: the units a release moves that the person did not pick. changesets moves a unit whenever
 * a workspace package it uses moves; this says through which package.
 */
export const draggedUnits = (
  plan: StatusPlan,
  dependencies: Record<string, string[]>,
  units: readonly UnitRef[],
  scope: ReadonlySet<string>,
): Companion[] => {
  const releases = moves(plan);
  const moving = new Set(releases.map(({ name }) => name));
  const named = new Set(
    releases.filter(({ changesets }) => changesets.length > 0).map(({ name }) => name),
  );
  const picked = units.filter(({ name }) => scope.has(name));
  return units.flatMap(({ name: app, packageName }) => {
    const release = releases.find(({ name }) => name === packageName);
    if (scope.has(app) || !release) return [];
    const chain = chainTo(packageName, dependencies, moving, named);
    const source = chain[chain.length - 1];
    const movers = picked
      .filter((unit) =>
        plan.changesets.some(
          ({ releases }) =>
            releases.some(({ name }) => name === source) &&
            releases.some(({ name }) => name === unit.packageName),
        ),
      )
      .map(({ name }) => name);
    const whose = movers.length > 0 ? `${movers.join(", ")}'s changes move` : "this release moves";
    return [
      {
        app,
        version: release.newVersion,
        with: movers,
        why:
          chain.length > 0
            ? `uses ${chain.join(" → ")}, which ${whose}`
            : "moves with this release",
      },
    ];
  });
};

/** The packages that use `name` themselves. */
const usersOf = (name: string, uses: Record<string, string[]>) =>
  Object.keys(uses).filter((user) => uses[user]?.includes(name));

/** Whether a unit uses `name`, itself or through other packages. */
const reachesUnit = (
  name: string,
  uses: Record<string, string[]>,
  unitNames: ReadonlySet<string>,
) => {
  // A set visits what is added while it is read, so this reaches every level.
  const reached = new Set([name]);
  reached.forEach((used) => usersOf(used, uses).forEach((user) => reached.add(user)));
  return [...reached].some((user) => unitNames.has(user));
};

/**
 * The packages a release keeps at their version though changesets would move them. A unit that uses
 * a picked one stays on the version of it already released. An internal package that only unpicked
 * units use waits with them, its changes still pending. What a picked unit uses, is fixed to, or
 * shares a changeset with goes, and so does every unit using an internal package that goes, as that
 * package has no release of its own to stay on. Empty when nothing would be dragged.
 */
export const leftBehind = (
  plan: StatusPlan,
  dependencies: Record<string, string[]>,
  units: readonly UnitRef[],
  { scope, fixed }: { scope: ReadonlySet<string>; fixed: readonly (readonly string[])[] },
): string[] => {
  const unitNames = new Set(units.map(({ packageName }) => packageName));
  const picked = new Set(
    units.filter(({ name }) => scope.has(name)).map(({ packageName }) => packageName),
  );
  const moving = new Set(moves(plan).map(({ name }) => name));
  const internal = new Set([...moving].filter((name) => !unitNames.has(name)));
  // No unit brings it later: it goes with whatever release comes first.
  const unused = [...internal].filter((name) => !reachesUnit(name, dependencies, unitNames));
  const together = [
    ...plan.changesets.map(({ releases }) => releases.map(({ name }) => name)),
    ...fixed,
  ];
  const goes = new Set([...picked, ...unused]);
  // changesets refuses to leave a package behind when one using it, or named with it, is not.
  // As above, what is added while the set is read is visited too.
  goes.forEach((name) => {
    dependencies[name]?.forEach((dependency) => goes.add(dependency));
    together
      .filter((group) => group.includes(name))
      .flat()
      .forEach((other) => goes.add(other));
    if (internal.has(name)) usersOf(name, dependencies).forEach((user) => goes.add(user));
  });
  const behind = Object.keys(dependencies).filter((name) => !goes.has(name));
  return behind.some((name) => moving.has(name)) ? behind : [];
};
