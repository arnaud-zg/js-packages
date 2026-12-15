import { publishedPackage } from "shiplane/plugin";
import { changesetText, planFrom, releaseToEntry, testContext, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const RESOLVER = testUnit("vite-workspace-resolver", {
  dir: "packages/vite-workspace-resolver",
  packageName: "vite-workspace-resolver",
  version: "0.1.0",
  module: "published-package",
});

const setUp = (tags: Record<string, string> = {}) => {
  const world = testContext({
    units: [RESOLVER],
    modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
    yes: true,
  });
  world.versioning.seed({
    pending: [],
    plan: planFrom([], { "vite-workspace-resolver": "0.1.0" }),
  });
  world.source.seed({
    tags,
    versionCommits: {
      "packages/vite-workspace-resolver@0.1.0": {
        sha: "f1",
        subject: "feat(vite-workspace-resolver): add Vite plugin resolving workspace exports (#11)",
      },
    },
  });
  world.shell.seed("npm view vite-workspace-resolver@0.1.0 version", {
    status: 1,
    stderr: "npm error code E404",
  });
  return world;
};

describe("the first release of a new package", () => {
  it("given a package added at 0.1.0 and never tagged, when a release runs, then it is tagged on the commit that added it and published, with no release PR", async () => {
    const { context, source, host, shell } = setUp();

    expect(await releaseToEntry(context)).toBe(true);

    expect(host.received.filter(({ type }) => type === "pr")).toEqual([]);
    expect(source.received).toContainEqual(
      expect.objectContaining({ type: "tag", name: "vite-workspace-resolver@0.1.0", sha: "f1" }),
    );
    expect(shell.calls.find(({ args }) => args[0] === "publish")).toMatchObject({
      command: "npm",
      args: ["publish", "./.shiplane-stage.tgz", "--access", "public", "--tag", "latest"],
    });
  });

  it("given an earlier version was tagged, when a version moved by hand is released, then it is not taken for a first release", async () => {
    const { context, source } = setUp({ "vite-workspace-resolver@0.0.9": "old" });

    await releaseToEntry(context);

    expect(source.received).toEqual([]);
  });

  it("given a package at 0.0.0, never versioned, when a release runs, then it waits for its first changeset", async () => {
    const world = testContext({
      units: [{ ...RESOLVER, version: "0.0.0" }],
      modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
    });
    world.versioning.seed({
      pending: [],
      plan: planFrom([], { "vite-workspace-resolver": "0.0.0" }),
    });
    world.source.seed({
      versionCommits: {
        "packages/vite-workspace-resolver@0.0.0": { sha: "f0", subject: "feat(new): add it" },
      },
    });

    await releaseToEntry(world.context);

    expect(world.source.received).toEqual([]);
  });

  it("given a never-tagged package a pending changeset names, when a release runs, then its release PR opens first and nothing is tagged", async () => {
    const { context, versioning, host, source } = setUp();
    host.seed({ prStates: { 1800: ["CLOSED"] } });
    const renamed = {
      id: "renamed",
      summary: "Renamed.",
      releases: [{ name: "vite-workspace-resolver", type: "minor" as const }],
    };
    versioning.seed({
      pending: [
        { id: renamed.id, text: changesetText({ "vite-workspace-resolver": "minor" }, "Renamed.") },
      ],
      plan: planFrom([renamed], { "vite-workspace-resolver": "0.1.0" }),
    });

    await releaseToEntry(context);

    expect(host.received.map(({ type }) => type)).toContain("pr");
    expect(source.received.filter(({ type }) => type === "tag")).toEqual([]);
  });
});
