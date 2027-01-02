import type { Environment } from "../domain/environment";
import type { ReleaseTag } from "../domain/tags";
import type { ReleaseContext } from "./context";
import type { UnitView } from "./readUnits";
import { mergesReleasePr } from "../domain/environment";
import { atStep } from "./atStep";
import { onMain } from "./autoRelease";
import { buildBeforeRelease } from "./buildBeforeRelease";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { readUnits, tagOf } from "./readUnits";
import { listed, paint } from "./say";
import { sayLeft } from "./shipSteps";
import { stepQuestsMet } from "./stepQuestsMet";
import { missingTags, tagRelease } from "./tagRelease";
import { checkout } from "./targets";

/** What a run takes to users on its own: the units that go, and the tags and notes they miss. */
export interface UsersRelease {
  going: readonly string[];
  tags: readonly ReleaseTag[];
}

/** The units named whose released version is tagged on the commit checked out. */
export const releasedHere = async (
  context: ReleaseContext,
  names: readonly string[],
): Promise<Set<string>> => {
  const { commit } = await checkout(context);
  const units = context.release.units.filter(({ name }) => names.includes(name));
  const found = await Promise.all(
    units.map(async ({ name, version }) => {
      const at = await context.services.sourceControl.tagCommit(tagOf(context, name, version));
      return at === commit ? [name] : [];
    }),
  );
  return new Set(found.flat());
};

/** Why a unit has nothing to take to users, or null when it has. */
const whyLeft = (
  { next, finishing }: UnitView,
  { released, merges }: { released: boolean; merges: boolean },
): string | null => {
  if (next === null) return "nothing new to release";
  if (finishing || released) return null;
  // This run just released all it could: what is left moved only with a unit that waits.
  if (merges) return "only what it uses changed, and that waits";
  return `${next} is not released yet: merge its release PR first`;
};

/**
 * What a run on main takes to users: each unit named whose release PR is merged, or whose first
 * version waits, once every required step ran its code. Null when one may not go, said: nothing is
 * tagged then. It writes nothing.
 */
export const planUsersRelease = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
): Promise<UsersRelease | null> => {
  if (!(await onMain(context))) return null;
  const [view, missing] = await Promise.all([readUnits(context), missingTags(context)]);
  if (view === null) return null;
  const { appFlow, flow: host } = context.release;
  const merges = mergesReleasePr(appFlow, host.approval);
  const tagFor = new Map(missing.map((tag) => [tag.app, tag]));
  const going = view.units.filter((unit) => {
    if (!names.includes(unit.unit)) return false;
    const why = whyLeft(unit, { released: tagFor.has(unit.unit), merges });
    if (why) sayLeft(context, unit.unit, why);
    return why === null;
  });
  // A version tagged already was agreed to: it only finishes.
  const untagged = going.filter(({ unit }) => tagFor.get(unit)?.needsTag);
  const { path, optional = [] } = view.flow;
  const skips = path
    .slice(0, path.indexOf(step))
    .filter(
      (name) =>
        optional.includes(name) &&
        untagged.some(({ flow, own }) => flow.path.includes(name) && !own.includes(name)),
    );
  if (skips.length > 0) {
    context.output.line(`  ${paint("yellow", "!")} Skips ${listed(skips)}: never tested there`);
  }
  if (!(await stepQuestsMet(context, going, step))) return null;
  const tags = going.flatMap(({ unit }) => tagFor.get(unit) ?? []);
  return { going: going.map(({ unit }) => unit), tags };
};

/**
 * Tags what was planned and publishes its notes, once the env of each unit is there and its build
 * passes: whatever fails leaves no tag. What the ship need not do again; null when it stops.
 */
export const tagUsersRelease = async (
  context: ReleaseContext,
  step: Environment,
  { going, tags }: UsersRelease,
): Promise<{ built: ReadonlySet<string>; envChecked: ReadonlySet<string> } | null> => {
  const at = atStep(context, step);
  const units = at.release.units.filter(({ name }) => going.includes(name));
  if (!(await checkEnvBeforeDeploy(at, { environment: step, units }))) return null;
  const built = await buildBeforeRelease(at, units);
  if (built === null) return null;
  // The config and the run's destination are the person's yes.
  const agreed = { ...context, options: { ...context.options, agreed: true } };
  if (!(await tagRelease(agreed, tags))) return null;
  return { built, envChecked: new Set(going) };
};
