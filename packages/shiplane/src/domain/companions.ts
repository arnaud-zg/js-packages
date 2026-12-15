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
 * a workspace package it uses moves, so it cannot stay behind; this says through which package.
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
