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
    world.prompter.answer({ api: "staging" });
    await startRelease(world.context, ON);
    const pr = { number: 42, url: "https://host.test/acme/repo/pull/42", head: "pr42" };
    world.host.seed({
      openPrs: [{ branch: "shiplane/release-2026-10-12-0900", pr }],
      prStates: { 42: ["MERGED"] },
    });
    world.prompter.answer(["api"], "production");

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
    world.prompter.answer({ api: "production" }, "production");
    expect(await startRelease(world.context, ON)).toBe(false);
    world.prompter.answer({ api: "production" }, "production");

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
  /** Why each closed record failed, as the code host shows it. */
  const refusals = (world: Awaited<ReturnType<typeof uploaded>>) =>
    world.host.received.flatMap((event) =>
      event.type === "record-failure" ? [event.description] : [],
    );
  const uploaded = async (staged: string[], at = "2026-10-12T08:50:00Z") => {
    const world = pathWorld(["production"], [{ name: "sdk", package: true }]);
    world.prompter.answer({ sdk: "production" }, "production");
    await startRelease(world.context, ON);
    const record = [...world.host.records.values()].find(({ ref }) => ref === "sdk@1.3.0");
    if (!record?.details) throw new Error("no record of sdk@1.3.0");
    Object.assign(record, {
      status: "in-progress",
      at,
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
    expect(world.output.lines).toContain(`  ✓ sdk@1.3.0 is uploaded: ${AWAITS}  10 min ago`);
    expect(world.asked).toEqual([]);
    expect(world.shipped()).toEqual(["sdk@1.3.0 fake/production in-progress"]);
  });

  it("given the registry no longer holds sdk, when the next release starts later, then it was refused: its record closes as failed and it ships again, unasked", async () => {
    // given
    const world = await uploaded([], "2026-10-12T08:00:00Z");
    world.prompter.answer({ sdk: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked).not.toContain("Was sdk@1.3.0 refused? Ship it again");
    expect(refusals(world)).toEqual(["Refused on fake"]);
    expect(world.output.lines).toContain(
      "  ✗ sdk@1.3.0 is gone from fake: refused, or never uploaded. The same version is offered again.",
    );
    expect(world.shipped()).toEqual([
      "sdk@1.3.0 fake/production failed",
      "sdk@1.3.0 fake/production success",
    ]);
  });

  it("given the registry no longer holds sdk minutes after its upload, when the person says it was refused, then it ships again", async () => {
    // given
    const world = await uploaded([], "2026-10-12T08:58:00Z");
    world.prompter.answer(true, { sdk: "production" }, "production");

    // when
    await startRelease(world.context, ON);

    // then
    expect(world.asked[0]).toBe("Was sdk@1.3.0 refused? Ship it again");
    expect(refusals(world)).toEqual(["Refused on fake"]);
    expect(world.shipped()).toEqual([
      "sdk@1.3.0 fake/production failed",
      "sdk@1.3.0 fake/production success",
    ]);
  });
});

describe("Feature: status closes what went out since the last release", () => {
  const AWAITS = "approve sdk@1.2.0 on the registry";
  const waiting = (published: string[], staged: string[] = []) => {
    const world = pathWorld(["production"], [{ name: "sdk", package: true, bump: null }]);
    const [record] = world.host.records.values();
    if (!record) throw new Error("no record of sdk@1.2.0");
    const details = {
      format: 1 as const,
      unit: "sdk",
      version: "1.2.0",
      branch: "main",
      environment: "production",
      provider: "fake",
      target: "@acme/sdk",
      url: null,
      via: "local" as const,
      awaits: AWAITS,
    };
    Object.assign(record, { status: "in-progress", details });
    world.registry.seed({ recorded: true, published, staged });
    return { ...world, record };
  };
  const read = (world: ReturnType<typeof waiting>) =>
    readUnits(world.context, { settle: "quiet", offline: true });

  it("given a staged version approved since, when status reads it, then its record closes as a success and nothing is asked", async () => {
    const world = waiting(["@acme/sdk@1.2.0"]);

    const view = await read(world);

    expect(world.record.status).toBe("success");
    expect(view?.units[0]?.latest.get("production")?.status).toBe("success");
    expect(world.asked).toEqual([]);
    expect(world.output.lines).toEqual([]);
  });

  it.each([
    ["still waiting on its registry", AWAITS, ["@acme/sdk@1.2.0"]],
    ["shipping from another terminal", undefined, []],
  ])(
    "given a version %s, when status reads it, then its record is left alone",
    async (_, awaits, staged) => {
      const world = waiting([], staged);
      Object.assign(world.record.details ?? {}, { awaits });

      await read(world);

      expect(world.record.status).toBe("in-progress");
      expect(world.asked).toEqual([]);
    },
  );

  it("given a staged version its registry no longer holds, when status reads it later, then its record closes as failed and nothing is asked", async () => {
    const world = waiting([]);
    world.record.at = "2026-10-12T08:00:00Z";

    const view = await read(world);

    expect(world.record.status).toBe("failed");
    expect(view?.units[0]?.latest.get("production")?.status).toBe("failed");
    expect(world.asked).toEqual([]);
    expect(world.output.lines).toEqual([]);
  });

  it("given a token that only reads deployments, when status reads an approved version, then it still shows", async () => {
    const world = waiting(["@acme/sdk@1.2.0"]);
    world.host.finishDeployment = () => Promise.reject(new Error("HTTP 403"));

    const view = await read(world);

    expect(view?.units).toHaveLength(1);
    expect(world.record.status).toBe("in-progress");
  });
});

describe("Feature: status on a release path", () => {
  it("given staging runs a test version, when status reads it, then each step shows what it runs and promote is next", async () => {
    // given
    const world = pathWorld(STAGED, [{ name: "api" }, { name: "sdk", package: true }]);
    world.prompter.answer({ api: "staging" });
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
