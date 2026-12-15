import { describe, expect, it } from "vitest";

import type { DeployFlow } from "../../domain/environment";
import { MemoryFiles } from "../../adapters/files/__fakes__/memory-files.fake";
import { packageRegistryFake } from "../../adapters/package-registry/__fakes__/package-registry.fake";
import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { publishedPackage } from "../../modules/published-package/published-package.module";
import { testContext, testUnit } from "../../testing/releaseContext";
import { shipTagged, shipTest } from "../shipStep";
import { plannedUnits } from "../testVersions";

// A step before the last ships a test version: tagged, recorded, shipped, changesets untouched.

const PATH: DeployFlow = { path: ["staging", "production"], users: "production" };
const manifest = (name: string) =>
  `${JSON.stringify({ name: `@acme/${name}`, version: "1.2.0" }, null, 2)}\n`;

const setUp = () => {
  const registry = packageRegistryFake();
  registry.fake.seed({ recorded: true });
  const files = new MemoryFiles({
    "apps/api/package.json": manifest("api"),
    "apps/sdk/package.json": manifest("sdk"),
  });
  const world = testContext({
    units: [
      testUnit("api", {
        version: "1.2.0",
        module: "backend-service",
        options: { service: "acme-api" },
      }),
      testUnit("sdk", { version: "1.2.0", module: "published-package" }),
    ],
    modules: [
      backendService({ serverHosting: serverHostingFake() }),
      publishedPackage({ packageRegistry: registry }),
    ],
    appFlow: PATH,
    yes: true,
    files,
  });
  world.context.release.stepped = true;
  world.source.seed({ tags: { "api@1.2.0": "old", "sdk@1.2.0": "old" } });
  world.versioning.seed({
    pending: [{ id: "a", text: "" }],
    plan: () => ({
      changesets: [],
      releases: ["api", "sdk"].map((name) => ({
        name: `@acme/${name}`,
        type: "minor" as const,
        oldVersion: "1.2.0",
        newVersion: "1.3.0",
        changesets: ["a"],
      })),
    }),
  });
  const ship = async (names = ["api", "sdk"], via: "local" | "ci" = "local") => {
    const planned = await plannedUnits(world.context);
    const units = planned
      .filter(({ unit }) => names.includes(unit.name))
      .map((unit) => ({ ...unit, commit: "head" }));
    return shipTest(world.context, "staging", { units, via });
  };
  return { ...world, registry: registry.fake, files, ship };
};

describe("Feature: a step before the last ships a test version", () => {
  it("given a service and a package with changesets, when they ship to staging, then each is tagged, pushed and recorded at 1.3.0-staging.0", async () => {
    // given
    const { ship, source, host } = setUp();

    // when
    const ok = await ship();

    // then
    expect(ok).toBe(true);
    expect(source.received.filter(({ type }) => type === "tag" || type === "push-tags")).toEqual([
      expect.objectContaining({ name: "api@1.3.0-staging.0", sha: "head" }),
      expect.objectContaining({ name: "sdk@1.3.0-staging.0", sha: "head" }),
      { type: "push-tags", names: ["api@1.3.0-staging.0", "sdk@1.3.0-staging.0"] },
    ]);
    expect([...host.records.values()]).toMatchObject([
      { ref: "api@1.3.0-staging.0", destination: "fake/staging", status: "success" },
      { ref: "sdk@1.3.0-staging.0", destination: "fake/staging", status: "success" },
    ]);
  });

  it("given a ship to staging, when it ends, then no release PR is open, changesets are pending and package.json is as it was", async () => {
    // given
    const { ship, host, versioning, files } = setUp();
    const before = files.all;

    // when
    await ship();

    // then
    expect(host.received.filter(({ type }) => type === "pr")).toEqual([]);
    expect(versioning.applied).toEqual([]);
    expect(files.all).toEqual(before);
  });

  it("given a publish that fails, when it stops, then package.json is put back and the record says failed", async () => {
    // given
    const { ship, shell, files, host } = setUp();
    const before = files.all;
    shell.seed("echo publish", { status: 1 });

    // when
    const ok = await ship(["sdk"]);

    // then
    expect(ok).toBe(false);
    expect(files.all).toEqual(before);
    expect([...host.records.values()].map(({ status }) => status)).toEqual(["failed"]);
  });

  it("given the tags cannot be pushed, when shipping, then nothing is recorded nor shipped", async () => {
    // given
    const { ship, source, host, shell } = setUp();
    source.failAt("push-tags", 1, new Error("offline"));

    // when
    const ok = await ship();

    // then
    expect(ok).toBe(false);
    expect(host.records.size).toBe(0);
    expect(shell.calls.filter(({ command }) => command === "echo")).toEqual([]);
  });

  it("given staging.0 shipped, when a fix ships, then it takes staging.1", async () => {
    // given
    const { ship, source } = setUp();
    await ship(["api"]);

    // when
    await ship(["api"]);

    // then
    expect(await source.tags()).toContain("api@1.3.0-staging.1");
  });
});

describe("Feature: a test version ships from its tag on the CI pipeline", () => {
  it("given a service going through the pipeline, when it ships, then the run is dispatched on the test tag at its step", async () => {
    // given
    const { ship, ci, source } = setUp();
    source.seed({ files: { "api@1.3.0-staging.0:ci/ship.yml": "on: dispatch" } });

    // when
    await ship(["api"], "ci");

    // then
    expect(ci.received).toEqual([
      expect.objectContaining({
        ref: "api@1.3.0-staging.0",
        inputs: { destination: "fake/staging", units: "api" },
      }),
    ]);
  });

  it.each([
    ["the same commit", "head", [["kit", "sdk"]]],
    ["two commits", "older", [["kit"], ["sdk"]]],
  ])(
    "given two packages tagged on %s, when they ship through the pipeline, then each commit gets one run, on its own tag",
    async (_where, commit, runs) => {
      // given
      const { context, ci, source } = setUp();
      context.release.units.push(
        testUnit("kit", { version: "1.2.0", module: "published-package" }),
      );
      context.release.units.sort((a, b) => a.name.localeCompare(b.name));
      ci.offers = () => true;
      source.seed({
        files: Object.fromEntries(
          ["kit", "sdk"].map((name) => [`${name}@1.3.0-staging.0:ci/ship.yml`, "on: dispatch"]),
        ),
      });
      const units = context.release.units
        .filter(({ module }) => module === "published-package")
        .map((unit) => ({ unit, next: "1.3.0", commit: unit.name === "sdk" ? commit : "head" }));

      // when
      await shipTest(context, "staging", { units, via: "ci" });

      // then
      expect(ci.received).toEqual(
        runs.map((names) =>
          expect.objectContaining({
            ref: `${names[0]}@1.3.0-staging.0`,
            inputs: { destination: "fake/staging", units: names.join(" ") },
          }),
        ),
      );
    },
  );

  it("given a runner on the commit of a test tag, when it ships staging, then it ships the version that tag names", async () => {
    // given
    const { context, source, host } = setUp();
    source.seed({ tags: { "api@1.2.0": "old", "api@1.3.0-staging.4": "head" } });
    context.options.ci = true;

    // when
    const ok = await shipTagged(context, "staging", { names: ["api"] });

    // then
    expect(ok).toBe(true);
    expect([...host.records.values()].map(({ ref }) => ref)).toEqual(["api@1.3.0-staging.4"]);
  });

  it("given a commit no test tag names, when a runner ships staging, then it stops and says so", async () => {
    // given
    const { context, output, host } = setUp();
    context.options.ci = true;

    // when
    const ok = await shipTagged(context, "staging", { names: ["api"] });

    // then
    expect(ok).toBe(false);
    expect(output.text).toContain("this commit has no staging tag for api");
    expect(host.records.size).toBe(0);
  });
});
