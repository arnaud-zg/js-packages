import { describe, expect, it, vi } from "vitest";

import { pathStatusCommand } from "../../cli/pathStatusCommand";
import { nextCommand } from "../../domain/nextMove";
import { readUnits } from "../readUnits";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { pathWorld } from "./pathWorld";

// One version for a whole release: made at the first required step, then moved as it is, whatever
// main holds since.

const STAGED = ["staging", "production"];
const ON = { via: "local" } as const;
const SITE = [{ name: "site" }];

/** 1.3.0 of every unit, made and shipped to staging. */
const staged = async (units: Parameters<typeof pathWorld>[1] = SITE, path = STAGED) => {
  const world = pathWorld(path, units);
  world.prompter.answer(Object.fromEntries(units.map(({ name }) => [name, "staging"])));
  expect(await startRelease(world.context, ON)).toBe(true);
  return world;
};

describe("Feature: users get the version that was tested", () => {
  it("given a path tested first, when a release starts, then its real version is made there", async () => {
    const world = await staged();

    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging success"]);
    expect(world.opened()).toHaveLength(1);
    expect(world.output.text).toContain("Next: pnpm shiplane promote");
  });

  it("given 1.3.0 on staging and a merge since, when it is promoted, then users get that same tag and the merge waits", async () => {
    const world = await staged();
    const tested = await world.source.tagCommit("site@1.3.0");
    world.merge(["site"], "feat: later (#50)", "minor");
    world.prompter.answer(["site"], "production");

    expect(await promoteRelease(world.context, ON)).toBe(true);

    expect(world.shipped()).toEqual([
      "site@1.3.0 fake/staging success",
      "site@1.3.0 fake/production success",
    ]);
    expect([...world.host.records.values()].at(-1)?.commit).toBe(tested);
    // Its own code, from a checkout of the tag: not what main holds now.
    expect(world.source.received.filter(({ type }) => type === "checkout")).toMatchObject([
      { ref: "site@1.3.0" },
    ]);
    expect(world.opened()).toHaveLength(1);
    const [site] = (await readUnits(world.context))?.units ?? [];
    expect(site?.next).toBe("1.4.0");
  });

  it("given a script, when it reads status as JSON, then it gets what is ready and the same next move", async () => {
    const world = await staged();
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);

    await pathStatusCommand(world.context, { json: true });

    const printed = write.mock.calls.map(([text]) => String(text)).join("");
    write.mockRestore();
    expect(JSON.parse(printed)).toMatchObject({
      units: [{ unit: "site", ready: [{ version: "1.3.0", from: "staging", to: "production" }] }],
      next: "promote",
    });
  });

  it("given users have it, when it is promoted again, then there is nothing to promote", async () => {
    const world = await staged();
    world.prompter.answer(["site"], "production");
    await promoteRelease(world.context, ON);

    expect(await promoteRelease(world.context, ON)).toBe(true);

    expect(world.shipped()).toHaveLength(2);
  });

  it("given staging failed, when it is promoted, then nothing goes to users", async () => {
    const world = pathWorld(STAGED, SITE);
    world.shell.seedOnce("echo deploy acme-site", { status: 1 });
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);

    await promoteRelease(world.context, ON);

    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging failed"]);
  });

  it("given two versions tested, when one is promoted, then users get the newest", async () => {
    const world = await staged();
    world.merge(["site"], "fix: later (#50)", "patch");
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);
    world.prompter.answer(["site"], "production");

    await promoteRelease(world.context, ON);

    expect(world.shipped().at(-1)).toBe("site@1.3.1 fake/production success");
  });

  it("given two apps and one failed on staging, when it is promoted, then only the other is offered", async () => {
    const world = pathWorld(STAGED, [{ name: "api" }, { name: "web" }]);
    world.shell.seedOnce("echo deploy acme-web", { status: 1 });
    world.prompter.answer({ api: "staging", web: "staging" });
    await startRelease(world.context, ON);
    world.prompter.answer(["api"], "production");

    await promoteRelease(world.context, ON);

    expect(world.shipped().filter((line) => line.includes("production"))).toEqual([
      "api@1.3.0 fake/production success",
    ]);
  });

  it("given three required steps, when it is promoted twice, then it goes through each", async () => {
    const world = await staged(SITE, ["staging", "beta", "production"]);
    world.prompter.answer(["site"], true, ["site"], "production");

    await promoteRelease(world.context, ON);
    await promoteRelease(world.context, ON);

    expect(world.shipped()).toEqual([
      "site@1.3.0 fake/staging success",
      "site@1.3.0 fake/beta success",
      "site@1.3.0 fake/production success",
    ]);
  });
});

describe("Feature: going back to an older version", () => {
  const live = async () => {
    const world = await staged();
    world.prompter.answer(["site"], "production");
    await promoteRelease(world.context, ON);
    return world;
  };

  it("given 1.3.0 is broken, when 1.2.0 is named, then users get it back once its step is typed", async () => {
    const world = await live();
    world.prompter.answer("production");

    expect(await promoteRelease(world.context, { ...ON, units: ["site@1.2.0"] })).toBe(true);

    expect(world.output.text).toContain("goes back from 1.3.0");
    expect(world.output.text).toContain("Data does not go back");
    const last = [...world.host.records.values()].at(-1);
    expect(last).toMatchObject({ ref: "site@1.2.0", destination: "fake/production" });
  });

  it("given users went back to 1.2.0, when it is promoted, then the bad version is not offered again", async () => {
    const world = await live();
    world.prompter.answer("production");
    await promoteRelease(world.context, { ...ON, units: ["site@1.2.0"] });
    const before = world.host.records.size;

    await promoteRelease(world.context, ON);

    expect(world.host.records.size).toBe(before);
    const view = await readUnits(world.context);
    expect(view && nextCommand(view.units, view.flow)).toBeNull();
  });

  it("given a secret changed, when the version users have is named, then it ships again", async () => {
    const world = await live();
    world.prompter.answer("production");

    await promoteRelease(world.context, { ...ON, units: ["site@1.3.0"] });

    expect(world.shipped().filter((line) => line.includes("production"))).toHaveLength(2);
  });

  it("given one step only, when an older version is named, then users get it back", async () => {
    const world = pathWorld(["production"], SITE);
    world.prompter.answer({ site: "production" }, "production", "production");
    await startRelease(world.context, ON);

    expect(await promoteRelease(world.context, { ...ON, units: ["site@1.2.0"] })).toBe(true);

    expect([...world.host.records.values()].at(-1)?.ref).toBe("site@1.2.0");
  });

  it.each([
    ["site@9.9.9", "site@9.9.9 has no tag"],
    ["nope@1.2.0", 'unknown unit "nope"'],
  ])("given %s, when it is named, then it says so and ships nothing", async (name, said) => {
    const world = await live();
    const before = world.host.records.size;

    expect(await promoteRelease(world.context, { ...ON, units: [name] })).toBe(false);

    expect(world.output.text).toContain(said);
    expect(world.host.records.size).toBe(before);
  });

  it("given a version staging never ran, when it is named, then it is refused", async () => {
    const world = pathWorld(STAGED, SITE);
    world.shell.seedOnce("echo deploy acme-site", { status: 1 });
    world.prompter.answer({ site: "staging" });
    await startRelease(world.context, ON);

    expect(await promoteRelease(world.context, { ...ON, units: ["site@1.3.0"] })).toBe(false);

    expect(world.output.text).toContain("site@1.3.0 never ran on staging");
  });
});

describe("Feature: an optional step is temporary", () => {
  const RC = [{ name: "rc", optional: true }, "staging", "production"];

  it("given an rc on its step, when main goes to staging, then nothing is asked about it and the version is new", async () => {
    const world = pathWorld(RC, SITE);
    world.prompter.answer({ site: "rc" }, { site: "staging" });
    await startRelease(world.context, ON);

    await startRelease(world.context, ON);

    expect(world.shipped()).toEqual([
      "site@1.3.0-rc.0 fake/rc success",
      "site@1.3.0 fake/staging success",
    ]);
  });

  it("given only an rc ran, when it is promoted, then nothing ships", async () => {
    const world = pathWorld(RC, SITE);
    world.prompter.answer({ site: "rc" });
    await startRelease(world.context, ON);

    await promoteRelease(world.context, ON);

    expect(world.shipped()).toHaveLength(1);
  });

  it("given --yes and --to staging, when no rc ran, then the release is not held back", async () => {
    const world = pathWorld(RC, SITE, { yes: true });

    expect(await startRelease(world.context, { ...ON, to: "staging" })).toBe(true);

    expect(world.shipped()).toEqual(["site@1.3.0 fake/staging success"]);
  });
});
