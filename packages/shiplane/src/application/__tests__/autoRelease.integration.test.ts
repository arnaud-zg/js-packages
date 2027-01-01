import type { Quest } from "maturity-score/decide";
import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { WorldUnit } from "./pathWorld";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// A run of the ship workflow that names units on a step with `autoRelease`: it makes their test
// version and its tag, then ships it, with nobody to ask.

const AUTO: ReleasePath = [{ name: "preview", optional: true, autoRelease: true }, "production"];
const API = { name: "api" };
const WEB = { name: "web" };

/** A runner on main, as the ship workflow starts it. */
const onRunner = (path: ReleasePath, units: readonly WorldUnit[]) => {
  const world = pathWorld(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  const run = (names: readonly string[], { asked = true, step = "preview" } = {}) =>
    shipTagged(world.context, step, { names, asked });
  const made = () =>
    world.source.received.flatMap((event) => (event.type === "tag" ? [event.name] : []));
  const pushed = () => world.source.received.filter(({ type }) => type === "push-tags");
  return { ...world, run, made, pushed };
};

/** The unit's package.json has a build script. */
const withBuild = (world: ReturnType<typeof onRunner>, name: string) =>
  world.files.write(
    `apps/${name}/package.json`,
    `${JSON.stringify({ name: `@acme/${name}`, version: "1.2.0", scripts: { build: "vite build" } }, null, 2)}\n`,
  );

const quest = (met: boolean): Quest => ({
  check: () => Promise.resolve({ met, evidence: met ? "all good" : "#12 is open" }),
});

describe("Feature: a run releases to a step on its own", () => {
  it("given an app with no tag, when a run on main names it, then it gets one version, one tag and one deployment", async () => {
    const { run, made, pushed, shipped, asked } = onRunner(AUTO, [API, WEB]);

    expect(await run(["api"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0"]);
    expect(pushed()).toEqual([{ type: "push-tags", names: ["api@1.3.0-preview.0"] }]);
    expect(shipped()).toEqual(["api@1.3.0-preview.0 fake/preview success"]);
    expect(asked).toEqual([]);
  });

  it("given several apps, when a run names them, then each has its own tag and deployment", async () => {
    const { run, made, shipped } = onRunner(AUTO, [API, WEB]);

    expect(await run(["api", "web"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0", "web@1.3.0-preview.0"]);
    expect(shipped()).toEqual([
      "api@1.3.0-preview.0 fake/preview success",
      "web@1.3.0-preview.0 fake/preview success",
    ]);
  });

  it("given the same run again, when it ends, then there is no second tag nor deployment", async () => {
    const { run, made, shipped } = onRunner(AUTO, [API]);
    await run(["api"]);

    expect(await run(["api"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0"]);
    expect(shipped()).toHaveLength(1);
  });

  it("given a deploy that failed, when the run starts again, then the same tag ships", async () => {
    const { run, made, shipped, shell } = onRunner(AUTO, [API]);
    shell.seedOnce("echo deploy acme-api", { status: 1 });
    expect(await run(["api"])).toBe(false);

    expect(await run(["api"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0"]);
    expect(shipped().at(-1)).toBe("api@1.3.0-preview.0 fake/preview success");
  });

  it("given one app tagged here already, when a run names it with another, then only the other gets a tag", async () => {
    const { run, made, shipped } = onRunner(AUTO, [API, WEB]);
    await run(["api"]);

    expect(await run(["api", "web"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0", "web@1.3.0-preview.0"]);
    expect(shipped()).toHaveLength(2);
  });

  it("given main gained a fix, when the run starts again, then it takes the next number", async () => {
    const { run, made, merge } = onRunner(AUTO, [API]);
    await run(["api"]);
    merge(["api"]);

    expect(await run(["api"])).toBe(true);

    expect(made()).toEqual(["api@1.3.0-preview.0", "api@1.3.0-preview.1"]);
  });

  it("given main moved for another app only, when the run starts again, then it says preview runs this code and tags nothing", async () => {
    const { run, made, merge, output } = onRunner(AUTO, [API, WEB]);
    await run(["api"]);
    merge(["web"]);

    expect(await run(["api"])).toBe(true);

    expect(made()).toHaveLength(1);
    expect(output.text).toContain("api  preview runs this code already");
  });

  it("given nothing new for one of two apps, when the run ends, then it says so and the other ships", async () => {
    const { run, made, output } = onRunner(AUTO, [API, { name: "web", bump: null }]);

    expect(await run(["api", "web"])).toBe(true);

    expect(output.text).toContain("web  nothing new to release");
    expect(made()).toEqual(["api@1.3.0-preview.0"]);
  });

  it("given a shipped version, when a person promotes it, then it goes to production", async () => {
    const { promoteRelease } = await import("../releaseOnPath");
    const { run, context, shipped } = onRunner(AUTO, [API]);
    await run(["api"]);
    context.options.ci = false;

    await promoteRelease(context, { dryRun: true });

    expect(shipped()).toHaveLength(1);
    expect(context.output).toMatchObject({
      text: expect.stringContaining("api@1.3.0 would ship to production") as string,
    });
  });
});

describe("Feature: what stops a run before any tag", () => {
  const nothingDone = ({ made, pushed, shipped }: ReturnType<typeof onRunner>) => {
    expect(made()).toEqual([]);
    expect(pushed()).toEqual([]);
    expect(shipped()).toEqual([]);
  };

  it("given a required step before it that never ran this code, then it names that step", async () => {
    const world = onRunner(["dev", { name: "preview", autoRelease: true }, "production"], [API]);

    expect(await world.run(["api@1.2.0"])).toBe(false);

    expect(world.output.text).toContain("api@1.2.0 never ran on dev, and it is required first");
    nothingDone(world);
  });

  it("given an optional step before it, then it goes past, and says so", async () => {
    const world = onRunner([{ name: "dev", optional: true }, ...AUTO], [API]);

    expect(await world.run(["api"])).toBe(true);

    expect(world.output.text).toContain("Skips dev: never tested there");
    expect(world.made()).toEqual(["api@1.3.0-preview.0"]);
  });

  it.each([
    [false, []],
    [true, ["api@1.3.0-preview.0"]],
  ])("given a quest met: %s, then the tags are %j", async (met, tags) => {
    const world = onRunner(
      [
        { name: "preview", optional: true, autoRelease: true, quests: { "Bug free": quest(met) } },
        "production",
      ],
      [API],
    );

    expect(await world.run(["api"])).toBe(met);

    expect(world.made()).toEqual(tags);
  });

  it("given a build that fails, then no app is tagged, and package.json is as it was", async () => {
    const world = onRunner(AUTO, [API, WEB]);
    withBuild(world, "web");
    const before = world.files.all;
    world.shell.seed("npm run build", { status: 1, stderr: "type error" });

    expect(await world.run(["api", "web"])).toBe(false);

    expect(world.output.text).toContain("type error");
    expect(world.files.all).toEqual(before);
    nothingDone(world);
  });

  it("given a build that passes, then it runs before the tag", async () => {
    const world = onRunner(AUTO, [API]);
    withBuild(world, "api");
    let tagsAtBuild: string[] | undefined;
    const capture = world.shell.capture.bind(world.shell);
    world.shell.capture = (command, args, options) => {
      if (args.join(" ") === "run build") tagsAtBuild = world.made();
      return capture(command, args, options);
    };

    expect(await world.run(["api"])).toBe(true);

    expect(tagsAtBuild).toEqual([]);
    expect(world.made()).toHaveLength(1);
  });

  it.each([
    [{ branch: "feat/x", head: "c1", originMain: "c1" }, "made from main only"],
    [{ branch: "main", head: "c1", originMain: "c2" }, "main moved since this run started"],
  ])("given the checkout is at %j, then it says %s", async (position, said) => {
    const world = onRunner(AUTO, [API]);
    world.source.seed({ position });

    expect(await world.run(["api"])).toBe(false);

    expect(world.output.text).toContain(said);
    nothingDone(world);
  });

  it("given an app whose own path has no such step, then it says so", async () => {
    const world = onRunner(AUTO, [API, { name: "web", path: ["production"] }]);

    expect(await world.run(["api", "web"])).toBe(false);

    expect(world.output.text).toContain("web never goes to preview");
    nothingDone(world);
  });

  it("given a push that is refused, then nothing ships and the tag is taken back", async () => {
    const world = onRunner(AUTO, [API]);
    world.source.failAt("push-tags", 1, new Error("Permission denied"));

    expect(await world.run(["api"])).toBe(false);

    expect(world.shipped()).toEqual([]);
    expect(await world.source.tags()).not.toContain("api@1.3.0-preview.0");
  });
});

describe("Feature: every other run ships what is tagged, as before", () => {
  it.each([
    ["a step without autoRelease", ["preview", "production"] as ReleasePath, true, true],
    ["autoRelease: false", [{ name: "preview", autoRelease: false }, "production"], true, true],
    ["no unit named", AUTO, false, true],
    ["a laptop", AUTO, true, false],
  ] satisfies [string, ReleasePath, boolean, boolean][])(
    "given %s, when no tag is there, then none is made",
    async (_case, path, asked, ci) => {
      const { run, made, output, context } = onRunner(path, [API]);
      context.options.ci = ci;

      expect(await run(["api"], { asked })).toBe(false);

      expect(made()).toEqual([]);
      expect(output.text).toContain("this commit has no preview tag for api");
    },
  );

  it("given a step without autoRelease, when a run finds no tag, then it says who can make one", async () => {
    const { run, output } = onRunner([{ name: "preview", optional: true }, "production"], [API]);

    expect(await run(["api"])).toBe(false);

    expect(output.text).toContain("make it from your machine, or give preview autoRelease: true");
  });

  it("given a step with autoRelease, when a run names no unit, then it says to name them", async () => {
    const { run, output } = onRunner(AUTO, [API]);

    expect(await run(["api"], { asked: false })).toBe(false);

    expect(output.text).toContain("Name the units to release");
    expect(output.text).not.toContain("autoRelease: true");
  });

  it("given the last step, when a run names an app, then no test version is made", async () => {
    const { run, made } = onRunner(AUTO, [API]);

    await run(["api"], { step: "production" });

    expect(made()).toEqual([]);
  });
});

describe("Feature: a dry run shows the version it would make", () => {
  it("given an app with no tag, then its version is said, and nothing is tagged nor shipped", async () => {
    const { context, output, made, shipped } = onRunner(AUTO, [API]);

    expect(await planTagged(context, "preview", { names: ["api"], asked: true })).toBe(true);

    expect(output.text).toContain("api@1.3.0-preview.0 would ship to preview");
    expect(output.text).toContain("nothing runs");
    expect(made()).toEqual([]);
    expect(shipped()).toEqual([]);
  });

  it("given nothing new, then it says so and plans nothing", async () => {
    const { context, output } = onRunner(AUTO, [{ name: "api", bump: null }]);

    expect(await planTagged(context, "preview", { names: ["api"], asked: true })).toBe(true);

    expect(output.text).toContain("api  nothing new to release");
    expect(output.text).not.toContain("Plan");
  });
});
