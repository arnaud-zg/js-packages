import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import { reachesUsers } from "../domain/environment";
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
): ReleaseContext => {
  const { release } = context;
  const users = reachesUsers(flowOf(context), step);
  return {
    ...context,
    release: {
      ...release,
      appFlow: { path: [step], users: users ? step : null },
      step: { name: step, test: !users, paths: pathsOf(context) },
      modules: release.modules.map(({ releasePath: _path, ...module }) => module),
      units: release.units.map((unit) => {
        const version = versions.get(unit.name);
        return version === undefined ? unit : { ...unit, version };
      }),
    },
  };
};
