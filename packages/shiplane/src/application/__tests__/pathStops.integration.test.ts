import { describe, expect, it } from "vitest";

import { nextCommand } from "../../domain/nextMove";
import { pathTable } from "../pathTable";
import { readUnits } from "../readUnits";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { pathWorld } from "./pathWorld";

// A run can stop anywhere: the next one goes on from there, and status says where that is.

const STAGED = ["staging", "production"];
const ON = { via: "local" } as const;

describe("Feature: a release to users stopped part way", () => {
  it("given the release PR already open, when it is promoted again, then it goes on from its merge and opens no other", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.prompter.answer(["api"], "staging");
    await startRelease(world.context, ON);
    const pr = { number: 42, url: "https://host.test/acme/repo/pull/42", head: "pr42" };
    world.host.seed({
      openPrs: [{ branch: "shiplane/release-2026-10-12-0900", pr }],
      prStates: { 42: ["MERGED"] },
    });
    world.prompter.answer(["api"], "production", "production");

    // when
    const ok = await promoteRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.output.text).toContain("Picking up release #42");
    expect(world.opened()).toEqual([]);
    expect(world.shipped().at(-1)).toBe("api@1.3.0 fake/production success");
  });

  it("given the last ship failed after its tag, when shiplane runs, then it ships the same version again, with no new release PR", async () => {
    // given
    const world = pathWorld(["production"], [{ name: "api" }]);
    world.shell.seedOnce("echo deploy", { status: 1 });
    world.prompter.answer(["api"], "production", "production");
    expect(await startRelease(world.context, ON)).toBe(false);
    world.prompter.answer(["api"], "production", "production");

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.opened()).toHaveLength(1);
    expect(world.shipped()).toEqual([
      "api@1.3.0 fake/production failed",
      "api@1.3.0 fake/production success",
    ]);
  });
});

describe("Feature: a unit that would reach users untested", () => {
  it("given api uses sdk and staging never ran api, when sdk alone goes to users, then it stops and names staging", async () => {
    // given
    const world = pathWorld(STAGED, [
      { name: "api" },
      { name: "sdk", package: true, path: ["production"] },
    ]);
    world.drags("sdk", "api");
    world.prompter.answer(["sdk"]);

    // when
    const ok = await startRelease(world.context, { ...ON, to: "production" });

    // then
    expect(ok).toBe(false);
    expect(world.output.text).toContain("api would go too");
    expect(world.output.text).toContain("pnpm shiplane --to staging");
    expect(world.opened()).toEqual([]);
  });
});

describe("Feature: a release its registry holds for approval", () => {
  const AWAITS = "approve sdk@1.3.0 on the registry";
  const uploaded = async (staged: string[]) => {
    const world = pathWorld(["production"], [{ name: "sdk", package: true }]);
    world.prompter.answer(["sdk"], "production", "production");
    await startRelease(world.context, ON);
    const record = [...world.host.records.values()].find(({ ref }) => ref === "sdk@1.3.0");
    if (!record?.details) throw new Error("no record of sdk@1.3.0");
    Object.assign(record, {
      status: "in-progress",
      details: { ...record.details, awaits: AWAITS },
    });
    world.registry.seed({ recorded: true, published: ["@acme/sdk@1.2.0"], staged });
    world.asked.length = 0;
    return world;
  };

  it("given sdk is staged, when the next release starts, then it shows as done and is not offered again", async () => {
    // given
    const world = await uploaded(["@acme/sdk@1.3.0"]);

    // when
    const ok = await startRelease(world.context, ON);

    // then
    expect(ok).toBe(true);
    expect(world.output.lines).toContain(`  ✓ sdk@1.3.0 is uploaded: ${AWAITS}`);
    expect(world.asked).toEqual([]);
    expect(world.shipped()).toEqual(["sdk@1.3.0 fake/production in-progress"]);
  });

  it("given the registry no longer holds sdk, when the next release starts and the person says it was refused, then it ships again", async () => {
    // given
    const world = await uploaded([]);
    world.prompter.answer(true, ["sdk"], "production", "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked[0]).toBe("Was sdk@1.3.0 refused? Ship it again");
    expect(world.shipped()).toEqual([
      "sdk@1.3.0 fake/production failed",
      "sdk@1.3.0 fake/production success",
    ]);
  });
});

describe("Feature: status on a release path", () => {
  it("given staging runs a test version, when status reads it, then each step shows what it runs and promote is next", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }, { name: "sdk", package: true }]);
    world.prompter.answer(["api"], "staging");
    await startRelease(world.context, ON);

    // when
    const view = await readUnits(world.context);

    // then
    if (view === null) throw new Error("no view");
    const lines = pathTable(world.context, view).map((line) =>
      // eslint-disable-next-line no-control-regex
      line.replace(/\u001B\[[0-9;]*m/g, ""),
    );
    expect(lines).toEqual([
      "       staging                         production",
      "  api  1.3.0-staging.0  ✓ 10 min ago   1.2.0  ✓ 10 min ago",
      "  sdk  ·                               1.2.0  ✓ 10 min ago   1.3.0 waiting",
    ]);
    expect(nextCommand(view.units, view.flow)).toBe("promote");
  });

  it("given the records cannot be read, when status reads offline, then it says so instead of stopping", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }]);
    world.host.failDeployments(new Error("HTTP 500"));

    // when
    const view = await readUnits(world.context, { offline: true });

    // then
    expect(view?.unread).toBe(true);
  });
});
