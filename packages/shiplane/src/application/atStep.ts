import type { Environment } from "../domain/environment";
import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";
import { reachesUsers } from "../domain/environment";
import { TRY } from "../domain/releasePath";
import { flowOf, pathsOf } from "./targets";

/**
 * The release as one step of its path sees it: that step alone, and each unit at the version it
 * ships there. What ships a step then never reads the others: whether the one before ran this code
 * is already settled. The units' values stay keyed by the whole path.
 */
export const atStep = (
  context: ReleaseContext,
  step: Environment,
  versions: ReadonlyMap<string, string> = new Map(),
  since?: ReadonlyMap<string, string>,
): ReleaseContext => {
  const flow = flowOf(context);
  const users = reachesUsers(flow, step);
  const test = flow.optional?.includes(step) ?? false;
  const autoRelease = flow.autoRelease?.includes(step) ?? false;
  const narrowed = (release: Release): Release => {
    const paths = pathsOf({ release });
    return {
      ...release,
      appFlow: { path: [step], users: users ? step : null },
      step: { name: step, test, users, autoRelease, paths, ...(since ? { since } : {}) },
      modules: release.modules.map(({ releasePath: _path, ...module }) => module),
      units: release.units.map((unit) => {
        const version = versions.get(unit.name);
        return version === undefined ? unit : { ...unit, version };
      }),
    };
  };
  return {
    ...context,
    release: narrowed(context.release),
    // Read again once a release PR merged: still at this step.
    load: async () => narrowed(await context.load()),
  };
};

/**
 * The release as `shiplane try` sees it: one place outside the path, for one branch, where no users
 * are. `name` is what the branch goes under.
 */
export const atTry = (
  context: ReleaseContext,
  name: string,
  versions: ReadonlyMap<string, string>,
): ReleaseContext => {
  const { release } = context;
  return {
    ...context,
    release: {
      ...release,
      appFlow: { path: [TRY], users: null },
      step: { name: TRY, test: true, users: false, paths: pathsOf({ release }), trying: name },
      modules: release.modules.map(({ releasePath: _path, ...module }) => module),
      units: release.units.map((unit) => ({
        ...unit,
        version: versions.get(unit.name) ?? unit.version,
      })),
    },
  };
};
