import type { Quest } from "maturity-score/decide";
import { fakeVersionControl } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import type { StepQuests } from "../../domain/stepQuests";
import { flowOfPath, ownPathProblem } from "../../domain/releasePath";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { testedFor } from "../testedFor";
import { pathWorld } from "./pathWorld";

const ON = { via: "local" } as const;
const API = { name: "api" };
const answering = (met: boolean, evidence: string): Quest => ({
  check: () => Promise.resolve({ met, evidence }),
});

/** An api on rc, and what production asks before it goes there. */
const onRc = async (quests: StepQuests) => {
  const world = pathWorld(
    [
      { name: "rc", optional: true },
      { name: "production", quests },
    ],
    [API],
  );
  world.prompter.answer({ api: "rc" });
  await startRelease(world.context, ON);
  return world;
};
const toUsers = (world: Awaited<ReturnType<typeof onRc>>) =>
  world.shipped().filter((ship) => ship.includes("fake/production"));

describe("Feature: a step asks its quests before a version goes there", () => {
  it("given every quest met, when promoted, then users get it and each answer is said", async () => {
    const world = await onRc({ "Bug free": answering(true, "no serious bug in 3 months") });
    world.prompter.answer(["api"], "production");

    await promoteRelease(world.context, ON);

    expect(toUsers(world)).toEqual(["api@1.3.0 fake/production success"]);
    expect(world.output.text).toContain("api: Bug free no serious bug in 3 months");
  });

  it("given one not met, when the person says no, then nothing ships and no is the suggestion", async () => {
    const world = await onRc({ "Bug free": answering(false, "#12 is open") });
    world.prompter.answer(["api"], false);

    await promoteRelease(world.context, ON);

    const question = "Go to production anyway? api: Bug free, #12 is open.";
    expect(world.asked.at(-1)).toBe(question);
    expect(world.prompter.initials[question]).toBe(false);
    expect(toUsers(world)).toEqual([]);
  });

  it("given one not met, when the person goes on anyway, then users get it", async () => {
    const world = await onRc({ "Bug free": answering(false, "#12 is open") });
    world.prompter.answer(["api"], true, "production");

    await promoteRelease(world.context, ON);

    expect(toUsers(world)).toEqual(["api@1.3.0 fake/production success"]);
  });

  it("given one that cannot be checked, when run with --yes, then it fails and nothing ships", async () => {
    const offline: Quest = { check: () => Promise.reject(new Error("rate limited")) };
    const world = pathWorld(
      [{ name: "rc", quests: { "Bug free": offline } }, "production"],
      [API],
      { yes: true },
    );

    const ok = await startRelease(world.context, { ...ON, to: "rc" });

    expect(ok).toBe(false);
    expect(world.output.text).toContain("could not check: rate limited");
    expect(world.shipped()).toEqual([]);
  });

  it("given a quest on the steps that ran it, when promoted, then it sees rc and when rc got it", async () => {
    let seen: unknown;
    const world = await onRc({
      Seen: {
        check: (subject) => {
          seen = subject;
          return Promise.resolve({ met: false, evidence: "just looking" });
        },
      },
    });
    world.prompter.answer(["api"], false);

    await promoteRelease(world.context, ON);

    expect(seen).toMatchObject({
      id: "api",
      names: ["@acme/api", "api"],
      version: "1.3.0",
      step: "production",
      ran: [{ step: "rc", version: "1.3.0-rc.0" }],
    });
  });

  it("given a step that asks nothing, then no quest runs for it", async () => {
    const world = await onRc({ "Bug free": answering(false, "#12 is open") });

    expect(world.shipped()).toEqual(["api@1.3.0-rc.0 fake/rc success"]);
    expect(world.output.text).not.toContain("Bug free");
  });

  it("given --dry-run, then the answers are said and nobody is asked", async () => {
    const world = await onRc({ "Bug free": answering(false, "#12 is open") });
    const before = world.asked.length;

    await promoteRelease(world.context, { ...ON, dryRun: true });

    expect(world.output.text).toContain("api: Bug free #12 is open");
    expect(world.asked).toHaveLength(before);
  });
});

describe("testedFor", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const ask = (options: Parameters<typeof testedFor>[0], ran: [string, string][]) =>
    testedFor(options).check(
      {
        id: "api",
        names: ["api"],
        step: "production",
        ran: ran.map(([step, at]) => ({ step, version: "1.3.0", at })),
      },
      {
        now,
        cwd: "/",
        env: {},
        fetch: globalThis.fetch,
        run: () => Promise.reject(new Error("not used")),
        versionControl: fakeVersionControl(),
      },
    );

  it.each([
    [{ days: 2, on: "rc" }, "2026-12-15T12:00:00Z", true, "2 days on rc"],
    [{ days: 2, on: "rc" }, "2026-12-16T12:00:00Z", false, "1 more day on rc"],
    [{ days: 2, on: "beta" }, "2026-12-01T12:00:00Z", false, "beta has not run this code"],
  ])("given %j and rc since %s, then met is %s: %s", async (options, at, met, evidence) => {
    expect(await ask(options, [["rc", at]])).toEqual({ met, evidence });
  });

  it("given no step named, then the one that ran it the longest counts", async () => {
    const ran: [string, string][] = [
      ["beta", "2026-12-12T12:00:00Z"],
      ["rc", "2026-12-17T11:00:00Z"],
    ];

    expect(await ask({ days: 3 }, ran)).toEqual({ met: true, evidence: "5 days on beta" });
  });
});

describe("quests in a config", () => {
  it.each([[{}], [{ Tested: "2 days" }], [[]]])(
    "given %j, then it says how to write them",
    (quests) => {
      expect(flowOfPath(["rc", { name: "production", quests }])).toContain(
        "the quests of production are quests by name, from shiplane.config.ts",
      );
    },
  );

  it("given quests on a module's own path, then it says where they go", () => {
    const own = flowOfPath([{ name: "production", quests: { Tested: testedFor() } }]);
    const release = flowOfPath(["rc", "production"]);
    if (typeof own === "string" || typeof release === "string") throw new Error("not a flow");

    expect(ownPathProblem(own, release)).toBe(
      "quests go on the steps of the release's own releasePath",
    );
  });
});
