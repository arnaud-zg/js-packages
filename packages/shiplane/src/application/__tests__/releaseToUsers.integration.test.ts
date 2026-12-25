import type { Quest } from "maturity-score/decide";
import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { WorldUnit } from "./pathWorld";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// A run of the ship workflow that names units on the last step, with `autoRelease` there: it tags
// the version a merged release PR brought, then ships it to users, with nobody to ask.

const AUTO: ReleasePath = [
  { name: "preview", optional: true, autoRelease: true },
  { name: "production", autoRelease: true },
];
const API = { name: "api" };
const WEB = { name: "web" };

/** A runner on main, as the ship workflow starts it. */
const onRunner = (path: ReleasePath, units: readonly WorldUnit[]) => {
  const world = pathWorld(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  world.shell.seedEnv({ GITHUB_STEP_SUMMARY: "/runner/summary.md" });
  const run = (names: readonly string[], step = "production", asked = true) =>
    shipTagged(world.context, step, { names, asked });
  const made = () =>
    world.source.received.flatMap((event) => (event.type === "tag" ? [event.name] : []));
  const toUsers = () => world.shipped().filter((line) => line.includes("fake/production"));
  /** The release PR of everything pending is merged. */
  const mergeRelease = () => world.context.load();
  return { ...world, run, made, toUsers, mergeRelease };
};

type Runner = ReturnType<typeof onRunner>;

/** Previewed, then its release PR merged: what a run on production finds. */
const released = async (units: readonly WorldUnit[], path = AUTO) => {
  const world = onRunner(path, units);
  expect(
    await world.run(
      units.map(({ name }) => name),
      "preview",
    ),
  ).toBe(true);
  await world.mergeRelease();
  return world;
};

const finalTags = ({ made }: Runner) => made().filter((tag) => !tag.includes("-preview."));

const nothingForUsers = (world: Runner) => {
  expect(finalTags(world)).toEqual([]);
  expect(world.toUsers()).toEqual([]);
};

const withBuild = (world: Runner, name: string) =>
  world.files.write(
    `apps/${name}/package.json`,
    `${JSON.stringify({ name: `@acme/${name}`, version: "1.3.0", scripts: { build: "vite build" } }, null, 2)}\n`,
  );

const unmet: Quest = { check: () => Promise.resolve({ met: false, evidence: "#12 is open" }) };

describe("Feature: a run releases to users on its own", () => {
  it("given a merged release PR, when a run names the app, then it gets one tag, its notes and one deployment", async () => {
    const world = await released([API]);

    expect(await world.run(["api"])).toBe(true);

    expect(finalTags(world)).toEqual(["api@1.3.0"]);
    expect(world.source.received).toContainEqual({ type: "push-tags", names: ["api@1.3.0"] });
    expect(await world.host.releasedTags()).toContain("api@1.3.0");
    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
    expect(world.asked).toEqual([]);
  });

  it("given the same run again, when it ends, then there is no second tag nor deployment", async () => {
    const world = await released([API]);
    await world.run(["api"]);

    expect(await world.run(["api"])).toBe(true);

    expect(finalTags(world)).toEqual(["api@1.3.0"]);
    expect(world.toUsers()).toHaveLength(1);
  });

  it("given two apps merged, when a run names one, then the other gets no tag", async () => {
    const world = await released([API, WEB]);

    expect(await world.run(["api"])).toBe(true);

    expect(finalTags(world)).toEqual(["api@1.3.0"]);
    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
  });

  it("given a deploy that failed, when the run starts again, then the same tag ships", async () => {
    const world = await released([API]);
    world.shell.seedOnce("echo deploy acme-api", { status: 1 });
    expect(await world.run(["api"])).toBe(false);

    expect(await world.run(["api"])).toBe(true);

    expect(finalTags(world)).toEqual(["api@1.3.0"]);
    expect(world.toUsers().at(-1)).toBe("api@1.3.0 fake/production success");
  });

  it("given a merge for another app after the release, when the run starts, then the app still ships", async () => {
    const world = await released([API, WEB]);
    world.merge(["web"]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
  });
});

describe("Feature: what stops a run before users get anything", () => {
  it("given a release PR someone else approves, not merged, then it says so, warns that nothing shipped, and passes", async () => {
    const world = onRunner(AUTO, [API]);
    world.context.release.flow = { ...world.context.release.flow, approval: "required" };
    await world.run(["api"], "preview");

    expect(await world.run(["api"])).toBe(true);

    expect(world.output.text).toContain("1.3.0 is not released yet: merge its release PR first");
    expect(world.output.text).toContain(
      "::warning title=api did not ship::1.3.0 is not released yet: merge its release PR first",
    );
    expect(world.output.text).toContain("::warning title=Nothing shipped");
    nothingForUsers(world);
  });

  it("given the app changed after its release PR merged, then the version released ships", async () => {
    const world = await released([API]);
    world.merge(["api"]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.toUsers()).toEqual(["api@1.3.0 fake/production success"]);
    const release = await world.source.tagCommit("api@1.3.0");
    expect(release).not.toBe((await world.source.position()).head);
  });

  it("given a package built on main and a change since the release, then its tag is built again from its own code", async () => {
    const world = onRunner(
      [{ name: "production", autoRelease: true }],
      [{ name: "sdk", package: true }],
    );
    await world.mergeRelease();
    withBuild(world, "sdk");
    world.registry.seed({ recorded: true, movedPast: true });
    world.merge(["sdk"]);
    const builtIn: (string | undefined)[] = [];
    const { capture, attach } = world.shell;
    world.shell.capture = (command, args, options) => {
      if (args.includes("build")) builtIn.push(options?.cwd);
      return capture(command, args, options);
    };
    world.shell.attach = (command, args, options) => {
      if (args.includes("build")) builtIn.push(options?.cwd);
      return attach(command, args, options);
    };

    expect(await world.run(["sdk"])).toBe(true);

    expect(builtIn).toEqual(["/repo/apps/sdk", "/checkouts/sdk@1.3.0/apps/sdk"]);
    expect(world.toUsers()).toEqual(["sdk@1.3.0 fake/production success"]);
  });

  it("given an optional step that never ran it, then it goes past, and says so", async () => {
    const world = onRunner(
      [
        { name: "preview", optional: true },
        { name: "production", autoRelease: true },
      ],
      [API],
    );
    await world.mergeRelease();

    expect(await world.run(["api"])).toBe(true);

    expect(world.output.text).toContain("Skips preview: never tested there");
    expect(finalTags(world)).toEqual(["api@1.3.0"]);
  });

  it("given a build that fails, then there is no tag", async () => {
    const world = await released([API]);
    withBuild(world, "api");
    world.shell.seed("npm run build", { status: 1, stderr: "type error" });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("type error");
    nothingForUsers(world);
  });

  it("given a push that is refused, then nothing ships and the tag is taken back", async () => {
    const world = await released([API]);
    // The first push was preview's.
    world.source.failAt("push-tags", 2, new Error("Permission denied"));

    expect(await world.run(["api"])).toBe(false);

    expect(world.toUsers()).toEqual([]);
    expect(await world.source.tags()).not.toContain("api@1.3.0");
  });

  it.each([
    [{ branch: "feat/x", head: "c2", originMain: "c2" }, "made from main only"],
    [{ branch: "main", head: "c2", originMain: "c3" }, "main moved since this run started"],
  ])("given the checkout is at %j, then it says %s", async (position, said) => {
    const world = await released([API]);
    world.source.seed({ position });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain(said);
    nothingForUsers(world);
  });

  it("given a first version no release PR brought and a quest not met, then it stops", async () => {
    const world = onRunner(
      [{ name: "production", autoRelease: true, quests: { "Bug free": unmet } }],
      [{ name: "api", bump: null, first: true }],
    );
    world.source.seed({
      versionCommits: { "apps/api@1.2.0": { sha: "c1", subject: "feat: the api (#1)" } },
    });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain("#12 is open");
    nothingForUsers(world);
  });
});

describe("Feature: every other run to users ships what is tagged, as before", () => {
  it.each([
    [
      "no autoRelease on the last step",
      [{ name: "preview", optional: true, autoRelease: true }, "production"],
      true,
      true,
    ],
    ["no unit named", AUTO, false, true],
    ["a laptop", AUTO, true, false],
  ] satisfies [string, ReleasePath, boolean, boolean][])(
    "given %s, when no tag is there, then none is made",
    async (_case, path, asked, ci) => {
      const world = await released([API], path);
      world.context.options.ci = ci;
      world.context.options.agreed = true;

      await world.run(["api"], "production", asked);

      nothingForUsers(world);
    },
  );
});

describe("Feature: a dry run shows the tag users would get", () => {
  it("given a merged release PR, then its tag is said, and nothing is tagged nor shipped", async () => {
    const world = await released([API]);

    expect(await planTagged(world.context, "production", { names: ["api"], asked: true })).toBe(
      true,
    );

    expect(world.output.text).toContain("api@1.3.0 would be tagged, then ship to production");
    expect(world.output.text).toContain("nothing runs");
    nothingForUsers(world);
  });
});
