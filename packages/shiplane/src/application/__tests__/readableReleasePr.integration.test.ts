import { describe, expect, it } from "vitest";

import type { PlannedChangeset } from "../../domain/changes";
import type { ReleaseUnit } from "../../domain/unit";
import { internalTool } from "../../modules/internal-tool/internal-tool.module";
import { planFrom } from "../../testing/plans";
import { changesetText, testContext, testUnit } from "../../testing/releaseContext";
import { openReleasePr } from "../openReleasePr";
import { prepareRelease } from "../prepareRelease";
import { missingTags, tagRelease } from "../tagRelease";

const APPS = ["web", "api", "mobile"];
const PACKAGES = [
  "ui",
  "utils",
  "config",
  "logger",
  "i18n",
  "icons",
  "theme",
  "forms",
  "hooks",
  "auth-client",
  "http-client",
  "db-client",
  "db-seed",
  "eslint-config",
  "tsconfig",
  "test-utils",
  "analytics",
  "storage",
  "router",
  "date-utils",
  "validation",
  "events",
  "cache",
  "flags",
];

// A changelog line hard-wrapped by its author: it must reach the reader exactly as written.
const WRAPPED_NOTE =
  "The web app carries the ids of\nthe app's last 20 API calls, so a report names the call that failed.";

const units = (version: (name: string) => string) => [
  ...APPS.map((name) => testUnit(name, { version: version(name) })),
  ...PACKAGES.map((name) => testUnit(name, { version: version(name), module: "internal-tool" })),
];

const FROM = (name: string) => (APPS.includes(name) ? "2.0.0" : "1.0.0");
const TO = (name: string) => (APPS.includes(name) ? "2.1.0" : "1.1.0");

const changesets: PlannedChangeset[] = [
  {
    id: "shared-build",
    summary: "Every unit builds with the shared config.",
    releases: [...APPS, ...PACKAGES].map((name) => ({ name: `@acme/${name}`, type: "minor" })),
  },
  { id: "web-call-ids", summary: WRAPPED_NOTE, releases: [{ name: "@acme/web", type: "minor" }] },
  {
    id: "ui-buttons",
    summary: "Buttons keep their focus ring.",
    releases: [{ name: "@acme/ui", type: "minor" }],
  },
];

/** A release of 27 units: three apps that deploy, 24 packages a release only versions and tags. */
const fleet = () => {
  const world = testContext({ units: units(FROM), modules: [internalTool()] });
  world.versioning.seed({
    pending: changesets.map(({ id, summary, releases }) => ({
      id,
      text: changesetText(
        Object.fromEntries(releases.map(({ name, type }) => [name, type])),
        summary,
      ),
    })),
    plan: planFrom(
      changesets,
      Object.fromEntries([...APPS, ...PACKAGES].map((name) => [`@acme/${name}`, FROM(name)])),
    ),
  });
  world.source.seed({ changed: ["apps/web/package.json"] });
  world.prompter.answer(true);
  return world;
};

const opened = async () => {
  const world = fleet();
  await openReleasePr(
    world.context,
    await prepareRelease(world.context, new Set([...APPS, ...PACKAGES])),
  );
  const commit = world.source.received.find((event) => event.type === "commit");
  const pr = world.host.received.find((event) => event.type === "pr");
  if (commit?.type !== "commit" || pr?.type !== "pr") throw new Error("no release PR opened");
  return { commit, pr, world };
};

/** Main after the release PR is squash merged as #42: each manifest moved from its old version to its new one. */
const merged = (subject: string, every: ReleaseUnit[]) => {
  const world = testContext({ units: every, modules: [internalTool()] });
  const manifest = (version: string) => JSON.stringify({ version });
  world.source.seed({
    versionCommits: Object.fromEntries(
      every.map(({ dir, version }) => [`${dir}@${version}`, { sha: "r1", subject }]),
    ),
    files: Object.fromEntries(
      every.flatMap(({ dir, name }) => [
        [`r1:${dir}/package.json`, manifest(TO(name))],
        [`r1^:${dir}/package.json`, manifest(FROM(name))],
      ]),
    ),
    tags: Object.fromEntries(every.map(({ name }) => [`${name}@${FROM(name)}`, "r0"])),
  });
  world.prompter.answer(true);
  return world;
};

const tagged = async (world: ReturnType<typeof merged>) => {
  await tagRelease(world.context, await missingTags(world.context));
  return world.source.received.flatMap((event) => (event.type === "tag" ? [event.name] : []));
};

describe("Feature: a release PR short enough to read", () => {
  it("given a release of 27 units, when the release PR opens, then one PR opens, titled under 100 characters with the apps by version and the packages counted", async () => {
    const { commit, pr, world } = await opened();

    expect(pr.title).toBe(commit.title);
    expect(world.host.received.filter((event) => event.type === "pr")).toHaveLength(1);
    expect(`${pr.title} (#12345)`.length).toBeLessThanOrEqual(100);
    expect(pr.title).toBe("chore(release): web 2.1.0, api 2.1.0, mobile 2.1.0 with 24 packages");
  });

  it("given a release of 27 units, when it is committed, then the commit keeps its hooks and its body is one line per unit, no changelog", async () => {
    const { commit } = await opened();
    const lines = commit.body?.split("\n") ?? [];

    expect(commit).not.toHaveProperty("skipHooks");
    expect(lines).toHaveLength(27);
    expect(lines[0]).toBe("web 2.0.0 -> 2.1.0");
    expect(lines).toContain("ui 1.0.0 -> 1.1.0");
    expect(commit.body).not.toContain("shared config");
  });

  it("given a release of 27 units, when the release PR opens, then only the apps get table rows and the packages sit in one collapsed list", async () => {
    const { pr } = await opened();

    expect(pr.body).toContain("| web    | 2.0.0 → 2.1.0 |");
    expect(pr.body).not.toMatch(/^\| ui /m);
    expect(pr.body).toContain("<summary>24 release-only units</summary>");
    expect(pr.body).toContain("- ui 1.0.0 → 1.1.0");
    expect(pr.body).not.toContain("Buttons keep their focus ring.");
    expect(pr.body).toContain("CHANGELOG.md");
    expect(pr.body).toContain("Squash and merge it by hand");
    expect(pr.body.length).toBeLessThan(4000);
  });

  it("given a changelog line its author wrapped, when the release PR opens, then the note reads exactly as written, in a collapsed section of its app", async () => {
    const { pr } = await opened();

    expect(pr.body).toContain("<summary>web 2.1.0</summary>");
    expect(pr.body).toContain(`- ${WRAPPED_NOTE}`);
  });

  it("given the 27-unit release PR squash merged, when tags are looked for, then every unit it moved is tagged, the counted ones too", async () => {
    const { commit } = await opened();

    const names = await tagged(merged(`${commit.title} (#42)`, units(TO)));

    expect(names).toHaveLength(27);
    expect(names).toEqual(expect.arrayContaining(["web@2.1.0", "ui@1.1.0", "flags@1.1.0"]));
  });

  it("given a release-titled commit whose manifest did not move the unit, when tags are looked for, then that unit is not tagged, even when the subject names it", async () => {
    const every = units(TO);
    const world = merged(
      "chore(release): web 2.1.0, api 2.1.0, mobile 2.1.0 with 24 packages (#42)",
      every,
    );
    const unmoved = JSON.stringify({ version: "2.1.0" });
    world.source.seed({
      files: Object.fromEntries(
        every.flatMap(({ dir }) => [
          [`r1:${dir}/package.json`, unmoved],
          [`r1^:${dir}/package.json`, unmoved],
        ]),
      ),
    });

    expect(await tagged(world)).toEqual([]);
  });

  it("given an old-style subject already on main, when tags are looked for, then every unit it names is tagged as before", async () => {
    const world = merged("chore(release): ui v1.1.0, utils v1.1.0 and web v2.1.0 (#41)", [
      testUnit("web", { version: "2.1.0" }),
      testUnit("ui", { version: "1.1.0", module: "internal-tool" }),
      testUnit("utils", { version: "1.1.0", module: "internal-tool" }),
    ]);
    // Read before this change, no manifest is consulted: the subject alone names them.
    world.source.seed({ files: {} });

    expect(await tagged(world)).toEqual(["web@2.1.0", "ui@1.1.0", "utils@1.1.0"]);
  });
});
