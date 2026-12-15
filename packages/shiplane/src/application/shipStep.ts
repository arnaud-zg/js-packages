import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { Planned } from "./testVersions";
import { reachesUsers } from "../domain/environment";
import { TRY } from "../domain/releasePath";
import { atStep } from "./atStep";
import { fail, listed } from "./say";
import { shipTo } from "./ship";
import { flowOf } from "./targets";
import { planTestVersions, tagTestVersions, versionsHere } from "./testVersions";
import { tryBranch } from "./tryBranch";

/**
 * Ships units to a step before the last one, each at its next test version from its commit: tagged
 * and pushed first, then recorded, then shipped. Their changesets stay pending.
 */
export const shipTest = async (
  context: ReleaseContext,
  step: Environment,
  { units, via }: { units: readonly (Planned & { commit: string })[]; via?: DeployPath },
): Promise<boolean> => {
  const versions = await planTestVersions(context, step, units);
  if (!(await tagTestVersions(context, versions))) return false;
  const named = new Map(versions.map(({ unit, version }) => [unit.name, version]));
  return shipTo(atStep(context, step, named), step, { scope: new Set(named.keys()), via });
};

/**
 * `shiplane ship --channel <provider>/<step>`, as a runner runs it: what the commit checked out is
 * tagged for. The last step ships the released versions, any other its test versions.
 */
export const shipTagged = async (
  context: ReleaseContext,
  step: Environment,
  { names, via }: { names: readonly string[]; via?: DeployPath },
): Promise<boolean> => {
  if (step === TRY) return tryBranch(context, { units: names });
  const scope = names.length > 0 ? { scope: new Set(names) } : {};
  if (reachesUsers(flowOf(context), step)) {
    return shipTo(atStep(context, step), step, { via, ...scope });
  }
  const versions = await versionsHere(context, step, names);
  const missing = names.filter((name) => !versions.has(name));
  if (versions.size === 0 || missing.length > 0) {
    fail(
      context,
      "No version to ship",
      `this commit has no ${step} tag${missing.length > 0 ? ` for ${listed(missing)}` : ""}.`,
      ["shiplane"],
    );
    return false;
  }
  return shipTo(atStep(context, step, versions), step, { via, scope: new Set(versions.keys()) });
};
