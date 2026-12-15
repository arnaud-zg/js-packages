import path from "node:path";

import type { Environment } from "../domain/environment";
import type { ReleaseUnit } from "../domain/unit";
import type { ReleaseContext } from "./context";
import type { Step } from "./steps";
import { moves } from "../domain/changes";
import { destinationOf } from "../domain/deploys";
import { tagName } from "../domain/tags";
import { sharedNumbers } from "../domain/testChannel";
import { nextStepVersion, releasedAs, stepVersion, taggedOn } from "../domain/testVersion";
import { readManifest } from "./manifest";
import { MANIFEST } from "./readScope";
import { readDeploys, versionOf } from "./settleDeploys";
import { runSteps } from "./steps";
import { checkout, decideContext, moduleOf, unitFlow, unitTarget } from "./targets";

/** A unit on its way: what its users will get once it reaches the last step. */
export interface Planned {
  unit: ReleaseUnit;
  next: string;
}

/** A unit at the version a step ships, on the commit it ships from. */
export interface TestVersion extends Planned {
  version: string;
  commit: string;
  tag: string;
  /** Its tag is there already: an earlier run stopped before it shipped. */
  tagged: boolean;
}

/**
 * What the pending changesets release, each unit at the version its users will get. The changesets
 * stay pending: only the last step uses them.
 */
export const plannedUnits = async (context: ReleaseContext): Promise<Planned[]> => {
  const releases = moves(await context.services.versioning.plan([], []));
  return context.release.units.flatMap((unit) => {
    const next = releases.find(({ name }) => name === unit.packageName)?.newVersion;
    return next ? [{ unit, next }] : [];
  });
};

/** The versions a unit's registry holds; none for an app, whose tags say it all. */
const publishedOf = async (context: ReleaseContext, unit: ReleaseUnit, step: Environment) => {
  const target = unitTarget(context, { unit, environment: step, ...(await checkout(context)) });
  return (
    (await target?.module.publishedVersions?.(decideContext(context), target.input)) ??
    ([] as string[])
  );
};

/** Units at the version a step ships next, one number shared by each group that releases together. */
export const planTestVersions = async (
  context: ReleaseContext,
  step: Environment,
  units: readonly (Planned & { commit: string })[],
): Promise<TestVersion[]> => {
  const { release, services } = context;
  const { tagFormat: format } = release;
  const tags = await services.sourceControl.tags();
  const deploys = await readDeploys(
    context,
    [...new Set(units.map(({ unit }) => moduleOf(context, unit)?.provider ?? ""))].map((provider) =>
      destinationOf(provider, step),
    ),
  );
  const numbered = await Promise.all(
    units.map(async ({ unit, next, commit }) => {
      const own = taggedOn(tags, { unit: unit.name, step, format }).map((version) =>
        tagName(unit.name, version, format),
      );
      const commits = new Map(
        await Promise.all(
          own.map(async (tag) => [tag, await services.sourceControl.tagCommit(tag)] as const),
        ),
      );
      const shipped = new Set(
        deploys.flatMap(({ saved }) =>
          saved && saved.status !== "failed" ? (versionOf(saved, unit.name, format) ?? []) : [],
        ),
      );
      const taken = nextStepVersion({
        next,
        step,
        unit: unit.name,
        format,
        commits,
        published: await publishedOf(context, unit, step),
        commit,
        shipped,
      });
      return { unit, next, commit, name: unit.packageName, ...taken };
    }),
  );
  const groups = (await services.versioning.fixedGroups?.()) ?? [];
  return sharedNumbers(numbered, groups).map(
    ({ unit, next, commit, number, version: own, tagged }) => {
      const version = stepVersion(next, step, number);
      return {
        unit,
        next,
        commit,
        version,
        tag: tagName(unit.name, version, format),
        tagged: tagged && version === own,
      };
    },
  );
};

/** Tags each test version on its commit and pushes the tags: nothing ships before they are there. */
export const tagTestVersions = (context: ReleaseContext, versions: readonly TestVersion[]) => {
  const { sourceControl } = context.services;
  const missing = versions.filter(({ tagged }) => !tagged);
  if (versions.length === 0) return Promise.resolve(true);
  const steps: Step[] = [
    ...missing.map(({ tag, commit, next }) => ({
      label: `tag ${tag} on ${commit.slice(0, 7)}`,
      run: () => sourceControl.tag(tag, commit, `${tag}\n\nA test version of ${next}.`),
      undo: {
        label: `delete the tag ${tag} here`,
        run: () => sourceControl.deleteTag(tag),
        byHand: () => [`git tag --delete ${tag}`],
      },
    })),
    {
      label: `push ${versions.length === 1 ? "its tag" : "the tags"}`,
      // Every one, also those an earlier run tagged: it may have stopped before the push.
      run: () => sourceControl.pushTags(versions.map(({ tag }) => tag)),
    },
  ];
  return runSteps(context, steps);
};

/**
 * On a runner: the version each unit ships to a step, from its tag on the commit checked out. Only
 * the units a tag names are there.
 */
export const versionsHere = async (
  context: ReleaseContext,
  step: Environment,
  names: readonly string[],
): Promise<Map<string, string>> => {
  const { release, services } = context;
  const { tagFormat: format } = release;
  const [{ commit }, tags] = await Promise.all([checkout(context), services.sourceControl.tags()]);
  const found = new Map<string, string>();
  for (const unit of release.units) {
    if (names.length > 0 && !names.includes(unit.name)) continue;
    if (!unitFlow(context, unit).path.includes(step)) continue;
    for (const version of taggedOn(tags, { unit: unit.name, step, format })) {
      const at = await services.sourceControl.tagCommit(tagName(unit.name, version, format));
      if (at !== commit) continue;
      found.set(unit.name, version);
      break;
    }
  }
  return found;
};

/**
 * Writes each unit's version into its package.json for the build and the publish to read, and gives
 * back what puts every file as it was: a test version is never committed. A mobile app gets the
 * version its users will see, since stores refuse a test version's suffix.
 */
export const writeVersions = (context: ReleaseContext, units: readonly ReleaseUnit[]) => {
  const { files } = context;
  const originals: { file: string; text: string }[] = [];
  for (const unit of units) {
    const { dir } = unit;
    const mobile = moduleOf(context, unit)?.capability === "mobile-distribution";
    const version = mobile ? releasedAs(unit.version) : unit.version;
    const file = path.posix.join(dir, MANIFEST);
    const text = files.read(file);
    const manifest = readManifest({ files, dir });
    if (text === null || !manifest || manifest.version === version) continue;
    originals.push({ file, text });
    files.write(file, `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);
  }
  return () => originals.forEach(({ file, text }) => files.write(file, text));
};
