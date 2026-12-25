import type { DeployFlow, Environment } from "../domain/environment";
import type { ReadyVersion, UnitState } from "../domain/nextMove";
import type { ScopeInfo } from "../domain/scope";
import type { ReleaseUnit } from "../domain/unit";
import type { Deploy } from "../ports/code-host.port";
import type { ReleaseContext } from "./context";
import { recordedNames } from "../domain/deploys";
import { releaseStepOf, requiredSteps } from "../domain/environment";
import { scopeChoices } from "../domain/scope";
import { tagName, versionIn } from "../domain/tags";
import { isPrerelease, releasedAs, stepOf } from "../domain/testVersion";
import { compareVersions } from "../domain/versions";
import { atStep } from "./atStep";
import { readScope, recordedPath } from "./readScope";
import { readDeploys, settlePath, versionOf } from "./settleDeploys";
import { checkout, decideContext, moduleOf, unitPath, unitTarget } from "./targets";
import { plannedUnits } from "./testVersions";

/** What a step got of a unit. */
export interface StepRun {
  version: string;
  status: "success" | "failed" | "in-progress";
  /** Null when only the registry tells. */
  commit: string | null;
  at: string | null;
  /** What a person still approves. */
  awaits?: string;
}

/** A unit, where it stands on its path, and what each step got. */
export interface UnitView extends UnitState {
  source: ReleaseUnit;
  /** The optional steps that run exactly its own code, whatever the rest of its fixed group does. */
  own: readonly Environment[];
  /** The newest ship to each step. */
  latest: ReadonlyMap<Environment, StepRun>;
  /** The newest ship that went through, on each step. */
  runs: ReadonlyMap<Environment, StepRun>;
  /** Every ship that went through, or only waits for a person, on each step, newest first. */
  had: ReadonlyMap<Environment, readonly StepRun[]>;
}

export interface PathView {
  flow: DeployFlow;
  units: UnitView[];
  /** The deploy records could not be read: what runs where is unknown. */
  unread?: true;
  /** Read only: how many records GitHub still shows in progress though they ended. */
  behind?: number;
}

const lastOf = ({ path }: DeployFlow) => path.at(-1) ?? path[0];
const newestFirst = (left: string, right: string) => compareVersions(right, left);

/** A unit's ships to a step, newest first. */
export const shipsTo = (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  { unit, step }: { unit: ReleaseUnit; step: Environment },
): StepRun[] => {
  const names = recordedNames(moduleOf(context, unit)?.provider ?? "", step);
  return deploys.flatMap(({ saved }) => {
    if (!saved || !names.includes(saved.destination)) return [];
    const version = versionOf(saved, unit.name, context.release.tagFormat);
    if (version === null) return [];
    const { status, commit, at, details } = saved;
    return [
      { version, status, commit, at, ...(details?.awaits ? { awaits: details.awaits } : {}) },
    ];
  });
};

/** The versions a unit's registry holds; none for an app, or when it cannot say. */
const registryVersions = async (context: ReleaseContext, unit: ReleaseUnit, step: Environment) => {
  const target = unitTarget(context, { unit, environment: step, ...(await checkout(context)) });
  if (!target?.module.publishedVersions) return [];
  try {
    return await target.module.publishedVersions(decideContext(context), target.input);
  } catch {
    return [];
  }
};

/** The version a unit's users get next, and whether its changesets are used already. */
const nextOf = (
  unit: ReleaseUnit,
  { planned, info, pending }: { planned?: string; info?: ScopeInfo; pending: boolean },
): Pick<UnitState, "next" | "finishing"> => {
  if (planned) return { next: planned };
  if (!info || !pending) return { next: null };
  if (info.tagged) return { next: unit.version, finishing: "tagged" };
  // A package added at 0.1.0 with no changeset goes through every step, as any new version.
  return info.firstRelease && !info.versioned
    ? { next: unit.version }
    : { next: unit.version, finishing: "untagged" };
};

/** Whether nothing a unit ships changed between a commit and `to`; no when the commit is unknown. */
export const sameCode = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  commit: string | null,
  to = "HEAD",
) => {
  if (commit === null) return false;
  try {
    return (await decideContext(context).changedCode(unit, commit, to)).length === 0;
  } catch {
    return false;
  }
};

/** What a unit's ships, tags, changesets and registry say of it. */
interface Known {
  deploys: readonly Deploy[];
  tags: ReadonlySet<string>;
  planned?: string;
  info?: ScopeInfo;
  pending: boolean;
}

/** Its version is uploaded and only a person's approval is left: nothing to release again. */
const isUploaded = (
  context: ReleaseContext,
  unit: ReleaseUnit,
  { deploys, step }: { deploys: readonly Deploy[]; step: Environment },
) => {
  const [newest] = shipsTo(context, deploys, { unit, step });
  return (
    newest?.status === "in-progress" &&
    newest.awaits !== undefined &&
    newest.version === unit.version
  );
};

/** What each step got: its records, else what the unit's registry and its users' step say. */
const runsOf = (
  context: ReleaseContext,
  unit: ReleaseUnit,
  { deploys, info, published }: Pick<Known, "deploys" | "info"> & { published: readonly string[] },
) => {
  const flow = unitPath(context, unit);
  const latest = new Map<Environment, StepRun>();
  const runs = new Map<Environment, StepRun>();
  const had = new Map<Environment, readonly StepRun[]>();
  for (const step of flow.path) {
    const ships = shipsTo(context, deploys, { unit, step });
    // Before any record, such as a package tested with an older shiplane, its registry tells.
    const known =
      step === lastOf(flow)
        ? info?.tagged && info.onStep
          ? unit.version
          : undefined
        : published.filter((version) => stepOf(version) === step).sort(newestFirst)[0];
    const told: StepRun[] = known
      ? [{ version: known, status: "success", commit: null, at: null }]
      : [];
    const [newest = told[0]] = ships;
    const [good] = [...ships.filter(({ status }) => status === "success"), ...told];
    if (newest) latest.set(step, newest);
    if (good) runs.set(step, good);
    const counted = ships.filter(
      ({ status, awaits }) => status === "success" || (status === "in-progress" && awaits),
    );
    had.set(step, [...counted, ...told]);
  }
  return { latest, runs, had };
};

/**
 * What a required step runs that no step after it ever got. A version users went back from stays
 * out: they had it, so only a person who names it brings it back.
 */
const readyOf = (
  flow: DeployFlow,
  { runs, had }: Pick<UnitView, "runs" | "had">,
): ReadyVersion[] => {
  const steps = requiredSteps(flow);
  return steps.slice(1).flatMap((to, index) => {
    const from = steps[index] ?? to;
    const version = runs.get(from)?.version;
    if (version === undefined || isPrerelease(version)) return [];
    const later = steps.slice(index + 1).flatMap((step) => had.get(step) ?? []);
    return later.some((run) => compareVersions(run.version, version) >= 0)
      ? []
      : [{ version, from, to }];
  });
};

const viewOf = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  known: Known,
): Promise<UnitView> => {
  const flow = unitPath(context, unit);
  const last = lastOf(flow);
  const tests = flow.path.filter((step) => flow.optional?.includes(step));
  const { next, finishing } = nextOf(unit, known);
  const published = tests.length > 0 ? await registryVersions(context, unit, last) : [];
  const { latest, runs, had } = runsOf(context, unit, { ...known, published });
  const tagged = [...known.tags].flatMap(
    (tag) => versionIn(tag, unit.name, context.release.tagFormat) ?? [],
  );
  const current: Environment[] = [];
  for (const step of tests) {
    const run = runs.get(step);
    if (next === null || !run || releasedAs(run.version) !== next) continue;
    if (await sameCode(context, unit, run.commit)) current.push(step);
  }
  // The version planned, or the one it was before main changed it: no user has it yet.
  const isUnderWay = (version: string) =>
    isPrerelease(version) &&
    (releasedAs(version) === next || compareVersions(releasedAs(version), unit.version) > 0);
  const released = tagged.filter((version) => !isPrerelease(version)).sort(newestFirst)[0];
  const wentThrough = (step: Environment) =>
    !tests.includes(step) ||
    [...tagged, ...published].some(
      (version) => stepOf(version) === step && releasedAs(version) === released,
    );
  const reached =
    next === null ? [] : tests.filter((step) => isUnderWay(runs.get(step)?.version ?? ""));
  const reachedAt = reached.flatMap((step) => {
    const at = runs.get(step)?.at;
    return at ? [{ step, at }] : [];
  });
  return {
    unit: unit.name,
    source: unit,
    flow,
    next,
    ...(finishing ? { finishing } : {}),
    ready: readyOf(flow, { runs, had }),
    current,
    own: current,
    reached,
    reachedAt,
    lastPath: released === undefined ? null : flow.path.filter(wentThrough),
    latest,
    runs,
    had,
  };
};

/** A fixed group goes on whole: what one of its units still misses on a step holds the others. */
const readyTogether = (view: UnitView, members: readonly UnitView[]) =>
  view.ready.filter(({ from }) =>
    members.every(({ flow, latest }) => {
      const run = flow.path.includes(from) ? latest.get(from) : undefined;
      return run === undefined || run.status === "success";
    }),
  );

/** A step runs a fixed group's code when it runs every one of its units': they release together. */
const asGroups = (units: readonly UnitView[], groups: readonly (readonly string[])[]) =>
  units.map((view): UnitView => {
    const group = groups.find((names) => names.includes(view.source.packageName));
    if (!group) return view;
    const together = units.filter(({ source }) => group.includes(source.packageName));
    const ready = readyTogether(view, together);
    if (view.next === null || view.finishing) return { ...view, ready };
    const members = together.filter(({ next, finishing }) => next !== null && !finishing);
    return {
      ...view,
      ready,
      current: view.current.filter((step) =>
        members.every(({ flow, current }) => !flow.path.includes(step) || current.includes(step)),
      ),
      reached: view.flow.path.filter((step) =>
        members.some(({ reached }) => reached.includes(step)),
      ),
    };
  });

/**
 * Where every unit stands on the release path. With `settle`, the ships an earlier run left in
 * progress are checked first: `ask` closes each as it turned out and asks the person about one that
 * cannot be told, null when nobody answers; `read` shows each as it turned out, says nothing and
 * writes nothing, counting the records left behind. Without it nothing is checked.
 */
export const readUnits = async (
  context: ReleaseContext,
  { settle, offline = false }: { settle?: "ask" | "read"; offline?: boolean } = {},
): Promise<PathView | null> => {
  const { release, services } = context;
  const last = lastOf(release.appFlow);
  // What needs no deploy record is read meanwhile: git and changesets, not GitHub or the registry.
  const local = Promise.all([
    plannedUnits(context),
    services.sourceControl.tags(),
    services.versioning.fixedGroups?.() ?? [],
  ]);
  // A failed read of the records ends the run before `local` is awaited: it must not go unhandled.
  local.catch(() => undefined);
  const recorded = await readDeploys(context, recordedPath(release)).catch((error: unknown) => {
    if (!offline) throw error;
    return null;
  });
  let deploys: Deploy[] = recorded ?? [];
  let behind = 0;
  if (settle) {
    const settled = await settlePath(context, deploys, {
      ask: settle === "ask",
      ...(settle === "read" ? { say: () => undefined, write: false } : {}),
    });
    if (settled === null) return null;
    deploys = settled.deploys;
    behind = settled.settled.filter((entry) => entry.behind).length;
  }
  const [planned, tags, groups] = await local;
  const scopeAt = async (step: Environment) => {
    const at = atStep(context, step);
    const info = await readScope(at, step, { deploys, tags });
    const choices = scopeChoices(info, step, at.release.appFlow);
    return { info, pending: new Set(choices.filter((c) => c.pending).map(({ app }) => app)) };
  };
  // A version is finished where it is made; the last step says what its users have.
  const steps = new Set([
    last,
    ...release.units.map((unit) => releaseStepOf(unitPath(context, unit))),
  ]);
  const scopes = new Map(
    await Promise.all([...steps].map(async (step) => [step, await scopeAt(step)] as const)),
  );
  const infoOf = (unit: ReleaseUnit) => scopes.get(last)?.info.find(({ app }) => app === unit.name);
  /** Its version is made and no required step has it: a version users have already is never made again. */
  const isPending = (unit: ReleaseUnit) => {
    const flow = unitPath(context, unit);
    const made = releaseStepOf(flow);
    if (!scopes.get(made)?.pending.has(unit.name)) return false;
    if (isUploaded(context, unit, { deploys, step: made })) return false;
    if (made === lastOf(flow)) return true;
    const info = infoOf(unit);
    return !(
      (info?.tagged && info.onStep) ||
      requiredSteps(flow).some((step) =>
        shipsTo(context, deploys, { unit, step }).some(
          ({ status, version }) => status === "success" && version === unit.version,
        ),
      )
    );
  };
  const units = await Promise.all(
    release.units.map((unit) =>
      viewOf(context, unit, {
        deploys,
        tags,
        planned: planned.find((entry) => entry.unit.name === unit.name)?.next,
        info: infoOf(unit),
        pending: isPending(unit),
      }),
    ),
  );
  return {
    flow: release.appFlow,
    units: asGroups(units, groups),
    ...(recorded ? {} : { unread: true }),
    ...(behind > 0 ? { behind } : {}),
  };
};

/** A version as its tag names it. */
export const tagOf = ({ release }: ReleaseContext, unit: string, version: string) =>
  tagName(unit, version, release.tagFormat);
