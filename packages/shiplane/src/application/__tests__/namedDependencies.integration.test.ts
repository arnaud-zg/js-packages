import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// A person names the units. A run adds the ones they depend on; `promote` with names typed stops.

const USERS: ReleasePath = [{ name: "production", autoRelease: true }];
const STAGED: ReleasePath = [
  { name: "staging", autoRelease: true },
  { name: "production", autoRelease: true },
];
const LOCAL = { via: "local" } as const;
const CLI = { name: "cli", package: true };
const SDK = { name: "sdk", package: true };
const ADDED = [
  { ...CLI, added: true },
  { ...SDK, added: true },
];

/** cli uses core, an internal package, which uses sdk. */
const linked = (...[path, units, options]: Parameters<typeof pathWorld>) => {
  const world = pathWorld(path, units, options);
  const dependencies = { "@acme/cli": ["@acme/core"], "@acme/core": ["@acme/sdk"] };
  world.versioning.dependencies = () => Promise.resolve(dependencies);
  return world;
};

/** A run of the ship workflow on main. */
const onRunner = (path: ReleasePath, units: Parameters<typeof pathWorld>[1]) => {
  const world = linked(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  world.shell.seedEnv({ GITHUB_STEP_SUMMARY: "/runner/summary.md" });
  const run = (names: readonly string[], step = "production") =>
    shipTagged(world.context, step, { names, asked: true });
  return { ...world, run };
};

const tagsMade = ({ source }: ReturnType<typeof linked>) =>
  source.received.filter(({ type }) => type === "tag");

describe("Feature: a run that names a unit without what it depends on", () => {
  it("given sdk merged and not released, when a run names cli alone, then sdk goes too, said, and both ship", async () => {
    const world = onRunner(USERS, ADDED);

    expect(await world.run(["cli"])).toBe(true);

    expect(world.output.text).toContain("sdk goes too: cli uses it");
    expect(tagsMade(world)).toHaveLength(2);
    expect([...world.shipped()].sort()).toEqual([
      "cli@1.2.0 fake/production success",
      "sdk@1.2.0 fake/production success",
    ]);
  });

  it("given the same units, when a run names both, then both ship", async () => {
    const world = onRunner(USERS, ADDED);

    expect(await world.run(["cli", "sdk"])).toBe(true);

    expect([...world.shipped()].sort()).toEqual([
      "cli@1.2.0 fake/production success",
      "sdk@1.2.0 fake/production success",
    ]);
  });

  it("given cli needs a release PR, when a run names it alone, then its PR is opened and sdk ships with it", async () => {
    const world = onRunner(USERS, [CLI, { ...SDK, added: true }]);

    expect(await world.run(["cli"])).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect([...world.shipped()].sort()).toEqual([
      "cli@1.3.0 fake/production success",
      "sdk@1.2.0 fake/production success",
    ]);
  });

  it("given a dry run, when it names cli alone, then it names sdk and tags nothing", async () => {
    const world = onRunner(USERS, ADDED);

    expect(await planTagged(world.context, "production", { names: ["cli"], asked: true })).toBe(
      true,
    );

    expect(world.output.text).toContain("sdk goes too: cli uses it");
    expect(tagsMade(world)).toEqual([]);
  });

  it("given sdk alone, which depends on nothing, when a run names it, then it ships and cli waits", async () => {
    const world = onRunner(USERS, ADDED);

    expect(await world.run(["sdk"])).toBe(true);

    expect(world.shipped()).toEqual(["sdk@1.2.0 fake/production success"]);
  });

  it("given sdk ships to another destination, when a run names cli, then it ships: sdk could not join that run", async () => {
    const world = onRunner(USERS, ADDED);
    world.context.release = {
      ...world.context.release,
      modules: world.context.release.modules.map((module) =>
        module.name.endsWith("-sdk") ? { ...module, provider: "elsewhere" } : module,
      ),
    };

    expect(await world.run(["cli"])).toBe(true);
  });

  it("given both on staging, when a run promotes cli alone, then sdk goes with it", async () => {
    const world = onRunner(STAGED, ADDED);
    expect(await world.run(["cli", "sdk"], "staging")).toBe(true);

    expect(await world.run(["cli"])).toBe(true);

    expect(world.output.text).toContain("sdk 1.2.0 goes too: cli uses it");
    expect(world.shipped().filter((line) => line.includes("production"))).toHaveLength(2);
  });

  it("given a machine released both and started one run each, when cli's run comes first, then it ships", async () => {
    const world = onRunner(STAGED, ADDED);
    await world.run(["cli", "sdk"], "staging");
    const tag = await world.source.tagCommit("cli@1.2.0");
    world.host.leave({
      ref: "cli@1.2.0",
      destination: "fake/production",
      commit: tag ?? "",
      status: "in-progress",
      details: {
        format: 1,
        unit: "cli",
        version: "1.2.0",
        branch: "main",
        environment: "production",
        provider: "fake",
        target: "cli",
        url: null,
        via: "ci",
      },
    });

    expect(await world.run(["cli"])).toBe(true);

    expect(world.output.text).not.toContain("Name sdk too");
  });
});

describe("Feature: promote with names typed", () => {
  const onStaging = async () => {
    const world = linked(["staging", "production"], [CLI, SDK]);
    world.prompter.answer({ cli: "staging", sdk: "staging" });
    await startRelease(world.context, LOCAL);
    return world;
  };
  const toUsers = ({ shipped }: Awaited<ReturnType<typeof onStaging>>) =>
    shipped().filter((line) => line.includes("production"));

  it("given both on staging, when cli alone is promoted, then it asks nothing, ships nothing and gives the command", async () => {
    const world = await onStaging();
    const asked = world.asked.length;

    expect(await promoteRelease(world.context, { ...LOCAL, units: ["cli"] })).toBe(false);

    expect(world.output.text).toContain("pnpm shiplane promote cli sdk");
    expect(world.asked).toHaveLength(asked);
    expect(toUsers(world)).toEqual([]);
  });

  it("given sdk named with its version, when both are promoted, then both ship", async () => {
    const world = await onStaging();
    world.prompter.answer("production");

    expect(await promoteRelease(world.context, { ...LOCAL, units: ["cli", "sdk@1.3.0"] })).toBe(
      true,
    );

    expect(toUsers(world)).toHaveLength(2);
  });

  it("given users go back to an older cli, when its version is named, then sdk does not hold it", async () => {
    const world = await onStaging();
    world.prompter.answer("production");

    await promoteRelease(world.context, { ...LOCAL, units: ["cli@1.2.0"] });

    expect(world.output.text).not.toContain("Name sdk too");
  });
});
