import type { BumpLevel, PlannedChangeset } from "../../domain/changes";
import type { ReleasePath } from "../../domain/releasePath";
import type { ReleaseModule } from "../../modules/module";
import { MemoryFiles } from "../../adapters/files/__fakes__/memory-files.fake";
import { mobileDistributionFake } from "../../adapters/mobile-distribution/__fakes__/mobile-distribution.fake";
import { packageRegistryFake } from "../../adapters/package-registry/__fakes__/package-registry.fake";
import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { staticHostingFake } from "../../adapters/static-hosting/__fakes__/static-hosting.fake";
import { flowOfPath } from "../../domain/releasePath";
import { nextVersion } from "../../domain/versions";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { internalTool } from "../../modules/internal-tool/internal-tool.module";
import { mobileApp } from "../../modules/mobile-app/mobile-app.module";
import { publishedPackage } from "../../modules/published-package/published-package.module";
import { webApp } from "../../modules/web-app/web-app.module";
import { planFrom } from "../../testing/plans";
import { changesetText, testContext, testUnit } from "../../testing/releaseContext";

/** A unit of the world: an app unless `package`, released at 1.2.0 unless `first`. */
export interface WorldUnit {
  name: string;
  package?: boolean;
  /** An app whose host gives every branch its own address. */
  site?: boolean;
  /** A mobile app, whose platform goes on building once the command ended. */
  mobile?: boolean;
  /** Its service on each step, and on `try`; `acme-<name>` everywhere unless said. */
  service?: string | Record<string, string>;
  /** Fewer steps than the release's. */
  path?: ReleasePath;
  /** What its pending changeset bumps; none when nothing is new. */
  bump?: BumpLevel | null;
  /** Never released: no tag names it. */
  first?: boolean;
  /** Its current version came with a plain merge, no release PR: nothing is pending, no tag yet. */
  added?: boolean;
  /** Nothing deploys it: a release only tags it. */
  internal?: boolean;
  /** Units with the same one share that changeset; each has its own unless said. */
  changeset?: string;
}

const CURRENT = "1.2.0";

/**
 * A repository on main with one release path, over Fakes of every port. Merging a pull request of
 * the release moves the versions and uses the changesets, as it does for real.
 */
export const pathWorld = (
  path: ReleasePath,
  given: readonly WorldUnit[],
  { yes = false, interactive = true }: { yes?: boolean; interactive?: boolean } = {},
) => {
  const flow = flowOfPath(path);
  if (typeof flow === "string") throw new Error(flow);
  const registry = packageRegistryFake();
  registry.fake.seed({ recorded: true });
  const platform = mobileDistributionFake();
  const moduleOf = (unit: WorldUnit): ReleaseModule => {
    const base = unit.internal
      ? internalTool()
      : unit.package
        ? publishedPackage({ packageRegistry: registry })
        : unit.site
          ? webApp({ staticHosting: staticHostingFake() })
          : unit.mobile
            ? mobileApp({ mobileDistribution: platform })
            : backendService({ serverHosting: serverHostingFake() });
    const named = { ...base, name: `${base.name}-${unit.name}` };
    return unit.path ? { ...named, releasePath: unit.path } : named;
  };
  const files = new MemoryFiles(
    Object.fromEntries(
      given.map(({ name }) => [
        `apps/${name}/package.json`,
        `${JSON.stringify({ name: `@acme/${name}`, version: CURRENT }, null, 2)}\n`,
      ]),
    ),
  );
  const world = testContext({
    units: given.map((unit) =>
      testUnit(unit.name, {
        version: CURRENT,
        module: moduleOf(unit).name,
        options:
          unit.package || unit.internal
            ? {}
            : unit.site
              ? { site: `acme-${unit.name}` }
              : unit.mobile
                ? { app: `acme-${unit.name}` }
                : { service: unit.service ?? `acme-${unit.name}` },
      }),
    ),
    modules: given.map(moduleOf),
    appFlow: flow,
    files,
    yes,
    interactive,
  });
  const { context, source, host, versioning, prompter } = world;
  let head = "c1";
  const bumps = new Map(
    given.map(({ name, added, bump = added ? null : "minor" }) => [name, bump]),
  );
  const versions = Object.fromEntries(given.map(({ name }) => [`@acme/${name}`, CURRENT]));
  const released = given.filter(({ first, added }) => !first && !added);
  const tags: Record<string, string> = Object.fromEntries(
    released.map(({ name }) => [`${name}@${CURRENT}`, "c0"]),
  );
  const versionCommits: Record<string, { sha: string; subject: string }> = Object.fromEntries(
    given
      .filter(({ added }) => added)
      .map(({ name }) => [
        `apps/${name}@${CURRENT}`,
        { sha: "c1", subject: `feat(${name}): first version (#40)` },
      ]),
  );
  const diffs: Record<string, string[]> = {};
  const commits: Record<string, { subject: string; files: string[] }[]> = {};
  source.seed({
    tags,
    versionCommits,
    diffs,
    commits,
    position: { branch: "main", head, originMain: head },
  });
  // What changed since a tag is what changed since its commit, as git reads it.
  const { diffNames } = source;
  source.diffNames = async (from, to) => diffNames((await source.tagCommit(from)) ?? from, to);
  // A record is on the commit its tag names, as the host reads it.
  host.startDeployment = async (record) =>
    host.leave({ ...record, commit: (await source.tagCommit(record.ref)) ?? head });
  released.forEach(({ name }) =>
    host.leave({
      ref: `${name}@${CURRENT}`,
      destination: "fake/production",
      commit: "c0",
      status: "success",
    }),
  );
  registry.fake.seed({
    recorded: true,
    published: released.map(({ name }) => `@acme/${name}@${CURRENT}`),
  });

  const dependencies: Record<string, string[]> = {};
  /** Units that move along with the one they use, with no changeset of their own. */
  const dragged = new Map<string, string>();
  const plan = () => {
    const idOf = (name: string) =>
      given.find((unit) => unit.name === name)?.changeset ?? `c-${name}`;
    const waiting = [...bumps].flatMap(([name, type]) => (type ? [{ name, type }] : []));
    const changesets = [...new Set(waiting.map(({ name }) => idOf(name)))].map(
      (id): PlannedChangeset => {
        const lines = waiting.filter(({ name }) => idOf(name) === id);
        return {
          id,
          summary: `${lines.map(({ name }) => name).join(", ")} changed.`,
          releases: lines.map(({ name, type }) => ({ name: `@acme/${name}`, type })),
        };
      },
    );
    versioning.seed({
      pending: changesets.map(({ id, summary, releases }) => ({
        id,
        text: changesetText(
          Object.fromEntries(releases.map(({ name, type }) => [name, type])),
          summary,
        ),
      })),
      plan: planFrom(changesets, versions),
      dependencies,
      folders: Object.fromEntries(given.map(({ name }) => [`@acme/${name}`, `apps/${name}`])),
    });
  };
  plan();

  /** Main gains a commit that changes these units. */
  const merge = (names: readonly string[], subject = "fix: a bug (#48)", bump?: BumpLevel) => {
    const before = head;
    head = `c${Number(head.slice(1)) + 1}`;
    const changed = names.map((name) => `apps/${name}/src/index.ts`);
    for (let at = Number(before.slice(1)); at >= 0; at -= 1) {
      const key = `c${at}..HEAD`;
      diffs[key] = [...(diffs[key] ?? []), ...changed];
      commits[key] = [{ subject, files: changed }, ...(commits[key] ?? [])];
    }
    names.forEach((name) => {
      if (bump) bumps.set(name, bump);
    });
    source.seed({ position: { branch: "main", head, originMain: head } });
    plan();
  };

  /** One unit uses another: releasing the one used moves both, whatever is held back. */
  const drags = (used: string, user: string) => {
    dependencies[`@acme/${user}`] = [`@acme/${used}`];
    dragged.set(user, used);
    const planned = versioning.plan;
    versioning.plan = async (...asked) => {
      const { changesets, releases } = await planned(...asked);
      if (!bumps.get(used)) return { changesets, releases };
      const moves = releases.some(({ name }) => name === `@acme/${user}`)
        ? releases
        : [
            ...releases,
            {
              name: `@acme/${user}`,
              type: "patch" as const,
              oldVersion: CURRENT,
              newVersion: nextVersion(CURRENT, "patch"),
              changesets: [],
            },
          ];
      return { changesets, releases: moves };
    };
  };

  // What merging the release PR does: the units it covers move, their changesets are gone.
  context.load = () => {
    const moved = versioning.applied.at(-1)?.held.flatMap(({ releases }) => releases) ?? [];
    const held = new Set(moved.map(({ name }) => name));
    head = `c${Number(head.slice(1)) + 1}`;
    source.seed({ position: { branch: "main", head, originMain: head } });
    host.seed({ openPrs: [] });
    const moving = new Map(bumps);
    dragged.forEach((used, user) => {
      if (!moving.get(user) && bumps.get(used) && !held.has(`@acme/${used}`)) {
        moving.set(user, "patch");
      }
    });
    const units = context.release.units.map((unit) => {
      const bump = moving.get(unit.name);
      if (!bump || held.has(unit.packageName)) return unit;
      const version = nextVersion(unit.version, bump);
      versionCommits[`${unit.dir}@${version}`] = {
        sha: head,
        subject: `chore(release): ${unit.name} v${version}`,
      };
      bumps.set(unit.name, null);
      versions[unit.packageName] = version;
      return { ...unit, version };
    });
    plan();
    // The next run reads main as it is now.
    context.release = { ...context.release, units };
    return Promise.resolve(context.release);
  };
  const open = host.createPr;
  host.createPr = async (pr) => {
    const created = await open(pr);
    host.seed({ prStates: { [created.number]: ["MERGED"] } });
    return created;
  };

  /** What shipped, as `<tag> <destination>`, in order, the versions users had before left out. */
  const shipped = () =>
    [...host.records.values()]
      .filter(({ commit }) => commit !== "c0")
      .map(({ ref, destination, status }) => `${ref} ${destination} ${status}`);
  const opened = () => host.received.filter(({ type }) => type === "pr");
  return {
    ...world,
    registry: registry.fake,
    platform: platform.fake,
    files,
    merge,
    drags,
    shipped,
    opened,
    asked: prompter.asked,
  };
};
