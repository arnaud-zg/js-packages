import { describe, expect, it } from "vitest";

import type { ReleasePath } from "../../domain/releasePath";
import type { WorldUnit } from "./pathWorld";
import { planTagged, shipTagged } from "../shipStep";
import { pathWorld } from "./pathWorld";

// The same flow with nobody at a terminal: a run on the first required step makes the version, a
// run on the next one takes that tag further.

const AUTO: ReleasePath = [
  { name: "staging", autoRelease: true },
  { name: "production", autoRelease: true },
];
const SITE = { name: "site" };

const onRunner = (path: ReleasePath = AUTO, units: readonly WorldUnit[] = [SITE]) => {
  const world = pathWorld(path, units, { yes: true, interactive: false });
  world.context.options.ci = true;
  world.shell.seedEnv({ GITHUB_STEP_SUMMARY: "/runner/summary.md" });
  const run = (step: string, ...names: string[]) =>
    shipTagged(world.context, step, { names, asked: true });
  const notes = () =>
    world.host.received.flatMap((event) => (event.type === "release" ? [event] : []));
  return { ...world, run, notes };
};

describe("Feature: runs release one version step by step", () => {
  it("given a change on main, when a run names the first required step, then it makes the version and ships it there", async () => {
    const world = onRunner();

    expect(await world.run("staging", "site")).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging success"]);
  });

  it("given a merge since staging, when a run names production, then users get the tested tag and no release PR opens", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    world.merge(["site"], "feat: later (#50)", "minor");

    expect(await world.run("production", "site")).toBe(true);

    expect(world.opened()).toHaveLength(1);
    expect(world.shipped().at(-1)).toBe("site@1.3.0 fake/production success");
  });

  it("given users have the newest version, when the weekly run starts, then it ships nothing and passes", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    await world.run("production", "site");

    expect(await world.run("production", "site")).toBe(true);

    expect(world.shipped()).toHaveLength(2);
    expect(world.output.text).toContain("::warning title=Nothing shipped");
  });

  it("given a version that never ran on staging, when a run names it, then the run page says why and what to do", async () => {
    const world = onRunner();
    world.source.seed({ tags: { "site@9.9.9": "c9" } });

    expect(await world.run("production", "site@9.9.9")).toBe(false);

    expect(world.output.text).toContain(
      "::error title=Nothing shipped::site@9.9.9 never ran on staging, and it is required first.%0ANext: pnpm shiplane status",
    );
  });

  it("given the first step failed, when a run names that version again, then it ships there", async () => {
    const world = onRunner();
    world.shell.seedOnce("echo deploy acme-site", { status: 1 });
    expect(await world.run("staging", "site")).toBe(false);

    expect(await world.run("staging", "site@1.3.0")).toBe(true);

    expect(world.shipped().at(-1)).toBe("site@1.3.0 fake/staging success");
  });

  it("given a test version, when a run names it on a required step, then it is refused", async () => {
    const world = onRunner();
    world.source.seed({ tags: { "site@1.3.0-rc.0": "c1" } });

    expect(await world.run("staging", "site@1.3.0-rc.0")).toBe(false);

    expect(world.shipped()).toEqual([]);
  });

  it("given an rc on a step that became required since, when a run goes to users, then the rc stays there", async () => {
    const world = onRunner();
    world.source.seed({ tags: { "site@1.3.0-staging.0": "c1", "site@1.2.0": "c0" } });
    world.host.leave({
      ref: "site@1.3.0-staging.0",
      destination: "fake/staging",
      commit: "c1",
      status: "success",
    });

    expect(await world.run("production", "site")).toBe(true);

    expect(world.shipped()).toEqual(["site@1.3.0-staging.0 fake/staging success"]);
  });

  it("given a step added after 1.3.0 ran on staging, when runs take it further, then it goes through the new step first", async () => {
    const auto = (name: string) => ({ name, autoRelease: true });
    const world = onRunner([auto("staging"), auto("beta"), auto("production")]);
    world.source.seed({ tags: { "site@1.3.0": "c1", "site@1.2.0": "c0" } });
    world.host.leave({
      ref: "site@1.3.0",
      destination: "fake/staging",
      commit: "c1",
      status: "success",
    });
    world.host.leave({
      ref: "site@1.2.0",
      destination: "fake/production",
      commit: "c0",
      status: "success",
    });

    expect(await world.run("production", "site@1.3.0")).toBe(false);
    expect(world.output.text).toContain("site@1.3.0 never ran on beta");
    expect(await world.run("beta", "site")).toBe(true);
    expect(await world.run("production", "site")).toBe(true);

    expect(world.shipped().slice(-2)).toEqual([
      "site@1.3.0 fake/beta success",
      "site@1.3.0 fake/production success",
    ]);
  });

  it("given a version that still waits for a person on staging, when it is named for users, then it is refused", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    for (const record of world.host.records.values()) {
      if (record.destination !== "fake/staging" || !record.details) continue;
      record.status = "in-progress";
      record.details.awaits = "approve it on the registry";
    }

    expect(await world.run("production", "site@1.3.0")).toBe(false);

    expect(world.output.text).toContain("site@1.3.0 never ran on staging");
    expect(world.shipped().filter((line) => line.includes("production"))).toEqual([]);
  });

  it("given a newer version is out, when users go back to one they skipped, then its notes are not the Latest", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    world.merge(["site"], "feat: later (#50)", "minor");
    await world.run("staging", "site");
    await world.run("production", "site");

    expect(await world.run("production", "site@1.3.0")).toBe(true);

    expect(world.notes().map(({ tag, latest }) => [tag, latest])).toEqual([
      ["site@1.4.0", true],
      ["site@1.3.0", false],
    ]);
  });

  it("given one app ready of two, when a run names both, then the ready one ships", async () => {
    const world = onRunner(AUTO, [SITE, { name: "api" }]);
    await world.run("staging", "site");

    expect(await world.run("production", "site", "api")).toBe(true);

    expect(world.shipped().filter((line) => line.includes("production"))).toEqual([
      "site@1.3.0 fake/production success",
    ]);
  });

  it("given a bad version live, when a run names the one before, then users go back to it", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    await world.run("production", "site");

    expect(await world.run("production", "site@1.2.0")).toBe(true);

    expect(world.output.text).toContain("goes back from 1.3.0");
    expect([...world.host.records.values()].at(-1)).toMatchObject({
      ref: "site@1.2.0",
      destination: "fake/production",
      status: "success",
    });
  });

  it("given production without autoRelease and a merge since, when a run names it, then it stops and says what to do", async () => {
    const world = onRunner([{ name: "staging", autoRelease: true }, "production"]);
    await world.run("staging", "site");
    world.merge(["site"]);

    expect(await world.run("production", "site")).toBe(false);

    expect(world.output.text).toContain("Give production autoRelease: true");
    expect(world.output.text).toContain("pnpm shiplane promote");
    expect(world.shipped()).toHaveLength(1);
  });

  it("given staging failed, when a run names production, then nothing reaches users", async () => {
    const world = onRunner();
    world.shell.seedOnce("echo deploy", { status: 1 });
    await world.run("staging", "site");

    await world.run("production", "site");

    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging failed"]);
  });

  it("given --dry-run on production, when a tag is ready, then it is shown and nothing ships", async () => {
    const world = onRunner();
    await world.run("staging", "site");

    expect(await planTagged(world.context, "production", { names: ["site"], asked: true })).toBe(
      true,
    );

    expect(world.output.text).toContain("site@1.3.0 would ship to production");
    expect(world.shipped()).toHaveLength(1);
  });
});

describe("Feature: release notes come out as the version goes to users", () => {
  it("given a version on staging, then it has no notes; once promoted, it has them", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    expect(world.notes()).toEqual([]);
    expect(world.output.text).not.toContain("publish its release notes");

    await world.run("production", "site");

    expect(world.notes()).toMatchObject([{ tag: "site@1.3.0" }]);
  });

  it("given a version users skipped, when the next one is promoted, then its notes start at what they had", async () => {
    const world = onRunner();
    await world.run("staging", "site");
    world.merge(["site"], "fix: later (#50)", "patch");
    await world.run("staging", "site");

    await world.run("production", "site");

    expect(world.notes()).toMatchObject([{ tag: "site@1.3.1", previous: "site@1.2.0" }]);
  });
});
