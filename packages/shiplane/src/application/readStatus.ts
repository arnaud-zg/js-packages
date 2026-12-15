import type { Environment } from "../domain/environment";
import type { OpenPr, ReleaseStep } from "../domain/releasePr";
import type { ReleaseTag } from "../domain/tags";
import type { ReleaseContext } from "./context";
import { nextStep, RELEASE_BRANCH_PREFIX } from "../domain/releasePr";
import { scopeChoices } from "../domain/scope";
import { tagName } from "../domain/tags";
import { readScope } from "./readScope";
import { reasonOf } from "./say";
import { missingTags } from "./tagRelease";
import { checkout, decideContext, moduleOf, unitTarget } from "./targets";

export interface UnitStatus {
  unit: string;
  target: string;
  version: string;
  tag: string;
  tagged: boolean;
  changesets: number;
  /** Something to release to this environment. */
  pending: boolean;
  hint: string;
  /** What its plugin reads from its own platform, such as each EAS build's verdict. */
  live?: unknown;
}

export interface ReleaseStatus {
  environment: Environment;
  units: UnitStatus[];
  releasePrs: OpenPr[];
  untagged: ReleaseTag[];
  /** The deploy records could not be read: what runs where is unknown. */
  unread?: true;
  next: ReleaseStep;
}

/** Where every unit stands on an environment, and the step a release takes next. Reads only. */
export const readStatus = async (
  context: ReleaseContext,
  environment: Environment,
): Promise<ReleaseStatus> => {
  let unread: true | undefined;
  const info = await readScope(context, environment, {
    unreadable: () => {
      unread = true;
    },
  });
  const choices = scopeChoices(info, environment, context.release.appFlow);
  const [releasePrs, untagged] = await Promise.all([
    context.services.codeHost.openPrsFrom(RELEASE_BRANCH_PREFIX).catch(() => []),
    missingTags(context),
  ]);
  const at = await checkout(context);
  const live = async (name: string) => {
    const unit = context.release.units.find((candidate) => candidate.name === name);
    const target = unit && unitTarget(context, { unit, environment, ...at });
    if (!target?.module.inspect) return {};
    const inspected = await target.module
      .inspect(decideContext(context), target.input)
      .catch((error: unknown) => ({
        error: reasonOf(error),
      }));
    return { live: inspected };
  };
  const units = await Promise.all(
    info.map(async (entry) => {
      const choice = choices.find(({ app }) => app === entry.app);
      const unit = context.release.units.find(({ name }) => name === entry.app);
      return {
        unit: entry.app,
        target: (unit && moduleOf(context, unit)?.provider) ?? "",
        version: entry.version,
        tag: tagName(entry.app, entry.version, context.release.tagFormat),
        tagged: entry.tagged,
        changesets: entry.changesets,
        pending: choice?.pending ?? false,
        hint: choice?.hint ?? "",
        ...(await live(entry.app)),
      };
    }),
  );
  return {
    environment,
    units,
    releasePrs,
    untagged,
    ...(unread ? { unread } : {}),
    next: nextStep({
      pending: info.reduce((sum, { changesets }) => sum + changesets, 0),
      releasePrs,
      untagged: untagged.length,
    }),
  };
};
