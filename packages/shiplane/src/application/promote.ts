import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { ReleaseContext } from "./context";
import type { PathView, UnitView } from "./readUnits";
import type { StartedRun } from "./watchRuns";
import { requiredSteps } from "../domain/environment";
import { namedVersion } from "../domain/namedVersion";
import { readyFor } from "../domain/nextMove";
import { isPrerelease } from "../domain/testVersion";
import { compareVersions } from "../domain/versions";
import { atStep } from "./atStep";
import { tagOf } from "./readUnits";
import { fail, paint } from "./say";
import { shipTo } from "./ship";
import { publishNotes } from "./tagRelease";
import { flowOf } from "./targets";
import { unknownUnits } from "./unknownUnit";

/** A version that has its tag, on its way to a step. */
export interface Promotion {
  view: UnitView;
  version: string;
  step: Environment;
}

const has = ({ had }: UnitView, step: Environment, version: string) =>
  had.get(step)?.some((run) => run.version === version) ?? false;

/** Whether a version went through on a step, approved when a person must. */
const ranOn = ({ had }: UnitView, step: Environment, version: string) =>
  had.get(step)?.some((run) => run.version === version && run.status === "success") ?? false;

/** The version a step runs now, when it is newer than the one going there. */
export const goesBackFrom = ({ view, version, step }: Promotion) => {
  const now = view.runs.get(step)?.version;
  return now !== undefined && compareVersions(now, version) > 0 ? now : null;
};

/** Whether it is the version ready for its step: any other is a person's own choice, or a way back. */
export const isNext = ({ view, version, step }: Promotion) =>
  readyFor(view, step)?.version === version;

/** Where a named version goes: the step after the furthest one that had it, or that one at the end. */
const stepFor = (view: UnitView, version: string): Environment => {
  const steps = requiredSteps(view.flow);
  const furthest = Math.max(0, ...steps.map((step, at) => (has(view, step, version) ? at : 0)));
  return steps[Math.min(furthest + 1, steps.length - 1)] ?? view.flow.path[0];
};

/** Why a version cannot go to a step, or null when it can. */
const problemOf = async (context: ReleaseContext, { view, version, step }: Promotion) => {
  const tag = tagOf(context, view.unit, version);
  if ((await context.services.sourceControl.tagCommit(tag)) === null) return `${tag} has no tag.`;
  const steps = requiredSteps(view.flow);
  const at = steps.indexOf(step);
  if (at < 0) return `${view.unit} never gets a released version on ${step}.`;
  const before = steps[at - 1];
  if (has(view, step, version)) return null;
  // The first step makes the versions: one whose ship failed there goes again.
  if (before === undefined) return isPrerelease(version) ? `${tag} is a test version.` : null;
  // Waiting for a person's approval there is not running there.
  if (ranOn(view, before, version)) return null;
  return `${tag} never ran on ${before}, and it is required first.`;
};

/**
 * The versions a person named, each with the step it goes to. A name without a version takes the
 * one that is ready. Null, said, when one cannot go: nothing ships then.
 */
export const namedPromotions = async (
  context: ReleaseContext,
  { units }: PathView,
  { names, to }: { names: readonly string[]; to?: Environment },
): Promise<Promotion[] | null> => {
  const unknown = unknownUnits(
    names.map((name) => namedVersion(name).unit),
    context.release.units,
    context,
  );
  if (unknown) {
    fail(context, "Nothing shipped", unknown.join("\n    "));
    return null;
  }
  const found: Promotion[] = [];
  for (const name of names) {
    const { unit, version: asked } = namedVersion(name);
    const view = units.find((entry) => entry.unit === unit);
    if (!view) continue;
    const ready = to === undefined ? view.ready[0] : readyFor(view, to);
    const version = asked ?? ready?.version;
    if (version === undefined) {
      context.output.line(`  ${paint("dim", "·")} ${unit}  ${paint("dim", "nothing to promote")}`);
      continue;
    }
    const step = to ?? (asked === undefined ? ready?.to : undefined) ?? stepFor(view, version);
    const promotion = { view, version, step };
    const problem = await problemOf(context, promotion);
    if (problem) {
      fail(context, "Nothing shipped", problem, ["pnpm shiplane status"]);
      return null;
    }
    found.push(promotion);
  }
  return found;
};

/** What going back means, said before anything ships. */
export const sayGoesBack = (context: ReleaseContext, promotions: readonly Promotion[]) =>
  promotions.forEach((promotion) => {
    const from = goesBackFrom(promotion);
    if (from === null) return;
    const { view, version, step } = promotion;
    context.output.line(
      `  ${paint("yellow", "!")} ${step} goes back from ${from} to ${tagOf(context, view.unit, version)}. Data does not go back.`,
    );
  });

/** The step as these versions see it: each at its own, and what its users had before. */
export const atPromotion = (
  context: ReleaseContext,
  step: Environment,
  promotions: readonly Promotion[],
) => {
  const since = new Map(
    promotions.flatMap(({ view, version }) => {
      const before = view.runs.get(step)?.version;
      return before && compareVersions(before, version) < 0
        ? [[view.unit, tagOf(context, view.unit, before)] as const]
        : [];
    }),
  );
  const versions = new Map(promotions.map(({ view, version }) => [view.unit, version]));
  return atStep(context, step, versions, flowOf(context).users === step ? since : undefined);
};

/** Ships tags that are there already to one step, whatever main holds since. */
export const shipPromotions = async (
  context: ReleaseContext,
  step: Environment,
  {
    promotions,
    via,
    held,
  }: { promotions: readonly Promotion[]; via?: DeployPath; held?: StartedRun[] },
): Promise<boolean> => {
  const at = atPromotion(context, step, promotions);
  const scope = new Set(promotions.map(({ view }) => view.unit));
  if (!(await publishNotes(at, scope))) return false;
  return shipTo(at, step, { scope, via, held, again: true });
};
