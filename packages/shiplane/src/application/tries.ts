import type { RecordDetails } from "../domain/deployRecord";
import type { LiveTry } from "../domain/tries";
import type { ReleaseUnit } from "../domain/unit";
import type { AppInput, ReleaseModule } from "../modules/module";
import type { Job } from "../ports/delivery.port";
import type { ReleaseContext } from "./context";
import { destinationOf } from "../domain/deploys";
import { TRY } from "../domain/releasePath";
import { byBranch, FORGOTTEN_AFTER_DAYS, liveTries, tryName } from "../domain/tries";
import { ago } from "../domain/words";
import { atTry } from "./atStep";
import { cleanedUnits } from "./cleanedUnits";
import { tryValues } from "./config/optionsFor";
import { listed, paint, reasonOf } from "./say";
import { readDeploys } from "./settleDeploys";
import {
  checkout,
  decideContext,
  flowOf,
  moduleOf,
  pathsOf,
  recordedAs,
  runCommands,
  shipPlanOf,
  unitFlow,
  unitTarget,
} from "./targets";
import { unattended } from "./unattended";

/** Where one unit of a branch goes, and what is there now. */
export interface Place {
  unit: ReleaseUnit;
  module: ReleaseModule;
  input: AppInput;
  tag: string;
  target: { name: string; url: string | null };
  /** What ships it, when its platform decided. */
  jobs?: readonly Job[];
  /** Another branch's try it would replace. */
  replaces?: LiveTry;
}

/** A unit a try cannot ship, and why, as a person reads it. */
export interface LeftOut {
  name: string;
  why: string;
}

const stepsOf = (context: ReleaseContext, unit: ReleaseUnit) => {
  const paths = pathsOf(context);
  return typeof paths === "function" ? paths(unit) : paths;
};

/** The names a try never takes: at one step of the path, the other steps' too. */
const reservedIn = (context: ReleaseContext, defaultBranch: string) => [
  ...flowOf(context).path,
  ...context.release.units.flatMap((unit) => [...stepsOf(context, unit)]),
  defaultBranch,
];

/** The name a branch is tried under here: never one a step or the default branch holds. */
export const nameOfTry = (context: ReleaseContext, branch: string, defaultBranch: string) =>
  tryName(branch, reservedIn(context, defaultBranch), context.release.tryName);

/** The name a try went under. A record that keeps none is from when the whole branch named it. */
const nameItHas = (
  context: ReleaseContext,
  { under, branch }: Pick<LiveTry, "under" | "branch">,
  defaultBranch: string,
) => under ?? tryName(branch, reservedIn(context, defaultBranch), "full-branch");

/** What a try replaces: the branch's own address, or the one place its unit shares. */
const placeOf =
  (context: ReleaseContext, defaultBranch: string) =>
  ({ unit, branch, under, provider, target }: RecordDetails) => {
    const found = context.release.units.find(({ name }) => name === unit);
    const own = found && moduleOf(context, found)?.tries !== undefined;
    return own
      ? `${unit} ${nameItHas(context, { under, branch }, defaultBranch)}`
      : `${provider} ${target}`;
  };

/** Where this release's tries are recorded, platform by platform. */
const triedAt = ({ release }: ReleaseContext) => [
  ...new Set(
    release.modules
      .filter(
        ({ name, releaseOnly }) =>
          !releaseOnly && release.units.some((unit) => unit.module === name),
      )
      .map(({ provider }) => destinationOf(provider, TRY)),
  ),
];

/** Every try still up, newest first. */
export const readTries = async (context: ReleaseContext): Promise<LiveTry[]> => {
  const destinations = triedAt(context);
  if (destinations.length === 0) return [];
  const [deploys, { defaultBranch }] = await Promise.all([
    readDeploys(context, destinations),
    checkout(context),
  ]);
  return liveTries(
    deploys.flatMap(({ saved }) => saved ?? []),
    placeOf(context, defaultBranch),
  );
};

/** Why a unit has nowhere to try a branch, or null when it has. */
const nowhere = (context: ReleaseContext, unit: ReleaseUnit, module: ReleaseModule) => {
  if (module.tries) return null;
  if (module.decidedBy) return `${module.provider} can't try a branch yet`;
  const { named, missing } = tryValues(unit.options, unitFlow(context, unit).path);
  if (named.length === 0) return `no test place, add \`${TRY}\` to its ${unit.file}`;
  return missing.length > 0
    ? `${listed(missing.map((key) => `\`${key}\``))} also needs a \`${TRY}\` in its ${unit.file}`
    : null;
};

/** The step a try would ship over, or undefined when its place is its own. */
const sameAs = async (context: ReleaseContext, { unit, module, target }: Place) => {
  if (module.capability === "package-registry") return undefined;
  const at = await checkout(context);
  return unitFlow(context, unit).path.find((step) => {
    const found = unitTarget(context, { unit, environment: step, ...at });
    const there = found && module.target?.(decideContext(context), found.input);
    if (!there) return false;
    return module.tries === "own" && target.url !== null
      ? there.url === target.url
      : there.name === target.name;
  });
};

/** One unit aimed at its try, as `context` is narrowed to it. */
const aimed = async (context: ReleaseContext, unit: ReleaseUnit): Promise<Place | null> => {
  const found = unitTarget(context, { unit, environment: TRY, ...(await checkout(context)) });
  if (!found) return null;
  const target = found.module.target?.(decideContext(context), found.input) ?? {
    name: unit.name,
    url: null,
  };
  return { unit, ...found, target };
};

/** What ships a try whose platform decides, or why it can't; null when the platform does not. */
const decideTry = async (trying: ReleaseContext, { module, input }: Place) => {
  if (!module.decide) return null;
  const decision = await module.decide(decideContext(trying), input);
  if (decision.action === "ship") return { jobs: decision.jobs };
  return {
    refused: decision.action === "fail" ? decision.detail : "its platform has nothing to ship",
  };
};

/** What ships one place: as its platform decided, or as its module says. */
export const jobsAt = (trying: ReleaseContext, { module, input, jobs }: Place) =>
  jobs ?? shipPlanOf(trying, module, input).jobs;

/** Where each unit of the branch goes, and those that have nowhere to go. */
export const placesOf = async (
  context: ReleaseContext,
  {
    trying,
    units,
    branch,
    under,
    live,
  }: {
    /** The release narrowed to this branch's try. */
    trying: ReleaseContext;
    units: readonly string[];
    branch: string;
    /** The name the branch goes under. */
    under: string;
    live: readonly LiveTry[];
  },
) => {
  const { defaultBranch } = await checkout(context);
  const keyOf = placeOf(context, defaultBranch);
  const places: Place[] = [];
  const leftOut: LeftOut[] = [];
  for (const unit of trying.release.units.filter(({ name }) => units.includes(name))) {
    const module = moduleOf(context, unit);
    // Nothing deploys it: there is nothing to try.
    if (!module || module.releaseOnly) continue;
    const why = nowhere(context, unit, module);
    const place = why === null ? await aimed(trying, unit) : null;
    const step = place ? await sameAs(context, place) : undefined;
    const decided = place && !step ? await decideTry(trying, place) : null;
    if (!place || step || decided?.refused !== undefined) {
      const reason =
        why ?? decided?.refused ?? `its \`${TRY}\` is the same place as ${step ?? "a step"}`;
      leftOut.push({ name: unit.name, why: reason });
      continue;
    }
    const key = keyOf({
      format: 1,
      unit: unit.name,
      version: unit.version,
      branch,
      under,
      environment: TRY,
      provider: module.provider,
      target: place.target.name,
      url: place.target.url,
      via: "local",
    });
    const there = live.find(
      (entry) => keyOf({ format: 1, environment: TRY, via: "local", ...entry }) === key,
    );
    places.push({
      ...place,
      ...(decided ? { jobs: decided.jobs } : {}),
      ...(there && there.branch !== branch ? { replaces: there } : {}),
    });
  }
  return { places, leftOut };
};

/** Takes one try down, then records that its place is empty. */
const remove = async (context: ReleaseContext, entry: LiveTry, defaultBranch: string) => {
  const name = nameItHas(context, entry, defaultBranch);
  const trying = atTry(context, name, new Map([[entry.unit, entry.version]]));
  const unit = trying.release.units.find((found) => found.name === entry.unit);
  const place = unit && (await aimed(trying, unit));
  if (!place) return;
  const commands = (await place.module.removeTry?.(decideContext(trying), place.input)) ?? [];
  await runCommands(
    { ...trying, options: { ...trying.options, quiet: true } },
    commands,
    context.release.root,
  );
  const { codeHost } = context.services;
  const { unit: named, version, branch, provider, target, url } = entry;
  const id = await codeHost.startDeployment({
    // The branch may be gone: the default one always is there.
    ref: defaultBranch,
    destination: recordedAs({ provider, environment: TRY }),
    details: {
      format: 1,
      unit: named,
      version,
      branch,
      under: name,
      environment: TRY,
      provider,
      target,
      url,
      via: "local",
      removed: true,
    },
  });
  await codeHost.finishDeployment({ id, outcome: "success" });
};

/**
 * Offers to take down the tries of branches whose pull request is over. Only with a person to ask,
 * and what cannot be removed is said, never in the way of the try being made.
 */
export const offerCleaning = async (
  context: ReleaseContext,
  live: readonly LiveTry[],
  current: string,
): Promise<LiveTry[]> => {
  const { output, prompter, services, clock } = context;
  const { endedPr } = services.codeHost;
  const kept = [...live];
  if (!endedPr || unattended(context)) return kept;
  const { defaultBranch } = await checkout(context);
  const removable = live.filter(({ unit, branch }) => {
    const found = context.release.units.find(({ name }) => name === unit);
    return branch !== current && found && moduleOf(context, found)?.tries === "own";
  });
  const over = [];
  for (const [branch, tries] of byBranch(removable)) {
    const ended = await endedPr(branch).catch(() => null);
    if (!ended) continue;
    const names = tries.map(({ unit }) => unit).join(", ");
    output.line(
      `  ${branch} was ${ended.how} ${ago(new Date(ended.at), clock.now())}. Its try is still up: ${names}.`,
    );
    over.push(...tries);
  }
  if (over.length === 0) return kept;
  const ask = new Set(over.map(({ branch }) => branch)).size === 1 ? "Remove it?" : "Remove them?";
  if (!(await prompter.confirm(ask, true))) return kept;
  for (const entry of over) {
    const what = `${entry.unit} of ${entry.branch}`;
    try {
      await context.progress.during(`remove ${what}`, "working", () =>
        remove(context, entry, defaultBranch),
      );
      kept.splice(kept.indexOf(entry), 1);
    } catch (error) {
      output.line(`  ${paint("yellow", "!")} Could not remove ${what}: ${reasonOf(error)}`);
    }
  }
  return kept;
};

const DAY = 24 * 60 * 60 * 1000;

/** One unit just released, and its tag. */
export interface Landed {
  unit: string;
  tag: string;
}

/**
 * Whether a try is finished once `commit` is released: its pull request was closed, or its
 * merged code is in that commit. Merged into another branch, that branch's own pull request says.
 * With no pull request, a week makes it forgotten. What the host cannot say throws.
 */
const isFinished = async (
  context: ReleaseContext,
  { branch, at }: Pick<LiveTry, "branch" | "at">,
  { commit, defaultBranch }: { commit: string; defaultBranch: string },
  seen: readonly string[] = [],
): Promise<boolean> => {
  const { codeHost, sourceControl } = context.services;
  if (seen.includes(branch)) return false;
  const ended = (await codeHost.endedPr?.(branch)) ?? null;
  // Tried again since it ended: somebody still looks at it.
  if (ended && new Date(ended.at) >= new Date(at)) {
    if (ended.how === "closed") return true;
    if (ended.into !== undefined && ended.into !== defaultBranch) {
      return isFinished(context, { branch: ended.into, at }, { commit, defaultBranch }, [
        ...seen,
        branch,
      ]);
    }
    if (ended.commit === undefined) return false;
    return (await sourceControl.mergeBase?.(ended.commit, commit)) === ended.commit;
  }
  if (await codeHost.prForBranch(branch)) return false;
  return context.clock.now().getTime() - new Date(at).getTime() > FORGOTTEN_AFTER_DAYS * DAY;
};

/**
 * Takes down the finished tries of the units just released, unless `cleanTries` is false. A try it
 * cannot read about stays up, and nothing here fails the release that shipped.
 */
export const removeFinishedTries = async (context: ReleaseContext, released: readonly Landed[]) => {
  const { output, services, progress } = context;
  const cleaned = cleanedUnits(context.release);
  const landed = released.filter(({ unit }) => cleaned.has(unit));
  if (landed.length === 0) return;
  const warn = (what: string, error: unknown) =>
    output.line(`  ${paint("yellow", "!")} ${what}  ${paint("dim", reasonOf(error))}`);
  let live: LiveTry[];
  try {
    live = await readTries(context);
  } catch (error) {
    warn("Could not read the tries still up", error);
    return;
  }
  const at = await checkout(context);
  for (const entry of live) {
    const here = landed.find(({ unit }) => unit === entry.unit);
    if (!here) continue;
    const what = `${entry.unit} of ${entry.branch}`;
    try {
      const commit = (await services.sourceControl.tagCommit(here.tag)) ?? at.commit;
      if (!(await isFinished(context, entry, { commit, defaultBranch: at.defaultBranch })))
        continue;
      await progress.during(`remove ${what}`, "working", () =>
        remove(context, entry, at.defaultBranch),
      );
      output.line(`  ${paint("green", "✓")} removed the try ${what}`);
    } catch (error) {
      warn(`Could not remove the try ${what}`, error);
    }
  }
};

/** Units with two steps in the same place: shipping to the first would reach the people of the last. */
export const stepsInOnePlace = async (context: ReleaseContext) => {
  const at = await checkout(context);
  return context.release.units.flatMap((unit) => {
    const module = moduleOf(context, unit);
    if (!module?.target || module.releaseOnly || module.capability === "package-registry")
      return [];
    const placed = new Map<string, string>();
    for (const step of unitFlow(context, unit).path) {
      const found = unitTarget(context, { unit, environment: step, ...at });
      const place = found && module.target(decideContext(context), found.input);
      if (!place) continue;
      const key = `${place.name} ${place.url}`;
      const twin = placed.get(key);
      if (twin) return [{ unit: unit.name, steps: [twin, step] }];
      placed.set(key, step);
    }
    return [];
  });
};

/** Units whose `try` is the same place as one of their steps: trying a branch would ship over it. */
export const triesOverAStep = async (context: ReleaseContext) => {
  const trying = atTry(context, "a-branch", new Map());
  const found: { unit: string; step: string }[] = [];
  for (const unit of trying.release.units) {
    const module = moduleOf(context, unit);
    if (!module || module.releaseOnly || module.tries || nowhere(context, unit, module)) continue;
    const place = await aimed(trying, unit);
    const step = place && (await sameAs(context, place));
    if (step) found.push({ unit: unit.name, step });
  }
  return found;
};
