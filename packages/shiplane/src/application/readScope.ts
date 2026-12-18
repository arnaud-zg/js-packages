import type { UnitRef } from "../domain/changes";
import type { Environment } from "../domain/environment";
import type { ScopeInfo } from "../domain/scope";
import type { ReleaseUnit } from "../domain/unit";
import type { Deploy } from "../ports/code-host.port";
import type { Release } from "./config/loadRelease";
import type { ReleaseContext } from "./context";
import { changesetApps } from "../domain/changes";
import { deployRunTitle, destinationsOf, recordedNames } from "../domain/deploys";
import { previousOf } from "../domain/environment";
import { deployedUsers } from "../domain/scope";
import { cameWithRelease, firstRelease, tagName } from "../domain/tags";
import { manifestVersion } from "./manifest";
import { readDeploys } from "./settleDeploys";
import { checkout, decideContext, flowOf, hasNoEnvironment, jobInput, moduleOf } from "./targets";

export const MANIFEST = "package.json";

/**
 * The commit that brought a unit's version, and whether that commit's own manifest change moved the
 * unit there, read before and after it. Null when no commit holds the version.
 */
export const versionBrought = async (
  { services }: ReleaseContext,
  { dir, version }: Pick<ReleaseUnit, "dir" | "version">,
) => {
  const commit = await services.sourceControl.versionCommit(dir, MANIFEST, version);
  if (!commit) return null;
  const manifest = `${dir}/${MANIFEST}`;
  const [after, before] = await Promise.all([
    services.sourceControl.fileAt(commit.sha, manifest).then(manifestVersion),
    services.sourceControl.fileAt(`${commit.sha}^`, manifest).then(manifestVersion),
  ]);
  // A manifest it cannot read leaves the commit's subject to say what it released.
  if (after === null) return { commit };
  return { commit, moved: after === version && before !== version };
};

export const unitRefs = (units: readonly ReleaseUnit[]): UnitRef[] =>
  units.map(({ name, packageName }) => ({ name, packageName }));

/** The units the pending changesets name. */
export const namedUnits = async ({ release, services }: ReleaseContext) =>
  new Set(
    (await services.versioning.pending()).flatMap(({ text }) =>
      changesetApps(text, unitRefs(release.units)),
    ),
  );

/** Every environment name an app's deploy may be recorded under, each provider's and the plain one. */
export const recordedPath = ({ appFlow, modules }: Pick<Release, "appFlow" | "modules">) => [
  ...new Set([
    ...appFlow.path,
    ...destinationsOf(
      modules.map(({ provider }) => provider),
      appFlow.path,
    ),
  ]),
];

/** A tag's deploy on an environment, from every record the host keeps under any of its `names`. */
export const deployedOn = (
  history: readonly Deploy[],
  tag: string,
  names: readonly Environment[],
) => {
  const titles = new Set(names.map((name) => deployRunTitle(tag, name)));
  const states = history.filter(({ title }) => titles.has(title)).map(({ state }) => state);
  if (states.includes("done")) return "done";
  return states.includes("running") ? "running" : "none";
};

/**
 * Each unit as the first question sees it: git for what is new, the host's deploy records for what
 * each environment runs. Throws when the host cannot say: nothing is guessed.
 */
export const readScope = async (
  context: ReleaseContext,
  environment: Environment,
  // Status only shows: it says what it could not read, and goes on as if nothing was deployed.
  {
    unreadable,
    deploys,
    tags: known,
  }: {
    unreadable?: (error: unknown) => void;
    /** The deploys the caller read already. */
    deploys?: readonly Deploy[];
    /** The tags the caller read already. */
    tags?: ReadonlySet<string>;
  } = {},
): Promise<ScopeInfo[]> => {
  const { release, services } = context;
  const previous = previousOf(flowOf(context), environment);
  const pending = await services.versioning.pending();
  const refs = unitRefs(release.units);
  const named = pending.map(({ text }) => changesetApps(text, refs));
  const [deployed, tags, dependencies] = await Promise.all([
    deploys ??
      readDeploys(context, recordedPath(release)).catch((error: unknown) => {
        if (!unreadable) throw error;
        unreadable(error);
        return [];
      }),
    known ?? services.sourceControl.tags(),
    services.versioning.dependencies(),
  ]);
  const deployable = new Set(
    release.units
      .filter((unit) => {
        const target = moduleOf(context, unit);
        return target !== undefined && !target.releaseOnly;
      })
      .map(({ name }) => name),
  );
  return Promise.all(
    release.units.map(async (unit) => {
      const tag = tagName(unit.name, unit.version, context.release.tagFormat);
      const target = moduleOf(context, unit);
      const decidedBy = target?.decidedBy;
      const brought = await versionBrought(context, unit);
      const tagged = (await services.sourceControl.tagCommit(tag)) !== null;
      // A module that reads its platform (a registry) says what runs; else deploy records do.
      const live = async (on: Environment) => {
        if (!target?.live || !tagged) {
          return (
            deployedOn(deployed, tag, target ? recordedNames(target.provider, on) : [on]) === "done"
          );
        }
        const at = await checkout(context);
        const input = jobInput(context, target, unit, { tag, environment: on, ...at });
        return target.live(decideContext(context), input).catch(() => false);
      };
      return {
        app: unit.name,
        version: unit.version,
        changesets: named.filter((apps) => apps.includes(unit.name)).length,
        tagged,
        versioned:
          brought !== null &&
          cameWithRelease({ app: unit.name, version: unit.version, ...brought }),
        firstRelease:
          !tagged &&
          brought !== null &&
          firstRelease(unit.name, unit.version, tags, context.release.tagFormat),
        onStep: await live(environment),
        onPrevious: previous === null || (await live(previous)),
        ...(decidedBy ? { decidedBy } : {}),
        ...(target?.releaseOnly ? { releaseOnly: true } : {}),
        ...(target && hasNoEnvironment(target) ? { noEnvironment: true } : {}),
        usedBy: deployedUsers(unit.packageName, dependencies, refs, deployable),
      };
    }),
  );
};
