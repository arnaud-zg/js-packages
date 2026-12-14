import type { DecideContext, JobInput } from "shiplane/plugin";
import { publishedPackage } from "shiplane/plugin";
import {
  ciPipelineFake,
  codeHostFake,
  RecordingShell,
  shipTo,
  sourceControlFake,
  TEST_FLOW,
  testContext,
  testUnit,
} from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const KIT = testUnit("kit", {
  dir: "packages/kit",
  packageName: "kit",
  version: "0.2.0",
  module: "published-package",
});

const VIEW = "npm view kit@0.2.0 version";
const DIST_TAGS = "npm view kit dist-tags";
const LIST = "npx --yes npm@^11.15.0 stage list";

const setUp = (staged = false) => {
  const world = testContext({
    units: [KIT],
    modules: [publishedPackage({ packageRegistry: npmPackageRegistry({ staged }) })],
  });
  world.source.seed({ tags: { "kit@0.2.0": "head-1" } });
  const ran = () => world.shell.calls.map(({ command, args }) => [command, ...args].join(" "));
  const publishes = () =>
    ran().some((line) => line.startsWith("npm publish") || line.includes("stage publish"));
  return { ...world, ran, publishes };
};

describe("whether npm already holds the version", () => {
  it("given npm answers no version for it, when it ships, then it is published", async () => {
    const { context, shell, prompter, publishes } = setUp();
    shell.seed(VIEW, { status: 0, stdout: "" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(true);
  });

  it("given npm already holds the version, when it ships again, then it is not published twice", async () => {
    const { context, shell, publishes } = setUp();
    shell.seed(VIEW, { stdout: "0.2.0\n" });
    shell.seed(DIST_TAGS, { stdout: JSON.stringify({ latest: "0.2.0" }) });

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(false);
  });

  it("given npm view fails though it printed the version, when it ships, then the version does not count as published", async () => {
    const { context, shell, prompter, publishes } = setUp();
    shell.seed(VIEW, { status: 1, stdout: "0.2.0\n", stderr: "npm error network" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(true);
  });
});

describe("publishing a checkout main moved past", () => {
  it("given code changed since the tag, when it ships, then it publishes from a fresh checkout of the tag", async () => {
    const { context, shell, source, prompter, publishes } = setUp();
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });
    source.seed({ diffs: { "head-1..head": ["packages/kit/src/index.ts"] } });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(true);
    const publish = shell.calls.find(({ command, args }) =>
      [command, ...args].join(" ").startsWith("npm publish"),
    );
    expect(publish?.cwd).toBe("/checkouts/kit@0.2.0/packages/kit");
  });
});

describe("staging when npm already took a staged upload", () => {
  it("given the version is already on npm under its tag and still listed as staged, when it ships, then it says it is on npm", async () => {
    const { context, shell, output, publishes } = setUp(true);
    shell.seed(VIEW, { stdout: "0.2.0" });
    shell.seed(DIST_TAGS, { stdout: JSON.stringify({ latest: "0.2.0" }) });
    shell.seed(LIST, { stdout: JSON.stringify([{ version: "0.2.0" }]) });

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(false);
    expect(output.text).toContain("on npm under latest");
    expect(output.text).not.toContain("staged on npm");
  });

  it("given an adapter that does not stage and a staged upload listed, when it ships, then it publishes without asking npm what waits", async () => {
    const { context, shell, prompter, ran, publishes } = setUp(false);
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });
    shell.seed(LIST, { stdout: JSON.stringify([{ version: "0.2.0" }]) });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(publishes()).toBe(true);
    expect(ran().some((line) => line.startsWith(LIST))).toBe(false);
  });
});

/** The adapter's own decision on fakes, with the files a release may move after a tag. */
const decideWorld = (versionFiles: string[] = []) => {
  const shell = new RecordingShell();
  const source = sourceControlFake();
  const context: DecideContext = {
    root: "/repo",
    shell,
    sourceControl: source.fake,
    codeHost: codeHostFake().fake,
    ciPipeline: ciPipelineFake().fake,
    units: [KIT],
    tagFormat: "{name}@{version}",
    versionFiles: new Set(versionFiles),
    changedCode: () => Promise.resolve([]),
    now: () => new Date("2026-01-01T00:00:00Z"),
    open: (adapter) => adapter.create({ root: "/repo", shell }),
  };
  const input: JobInput<Record<string, unknown>> = {
    flow: TEST_FLOW,
    unit: KIT,
    tag: "kit@0.2.0",
    environment: "preview",
    commit: "head-2",
    defaultBranch: "main",
    options: { access: "public", tag: "latest" },
  };
  const port = npmPackageRegistry().create({ root: "/repo", shell });
  return { shell, source: source.fake, context, input, port };
};

describe("what npm decides for a tag", () => {
  it("given the version was never tagged, when it decides, then it is not released and nothing ships", async () => {
    const { context, input, port, shell } = decideWorld();
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });

    await expect(port.decide(context, input)).resolves.toEqual({
      action: "none",
      status: "not released yet",
    });
  });

  it("given only version files changed since the tag's commit, when it decides, then it publishes", async () => {
    const { context, input, port, shell, source } = decideWorld(["packages/kit/package.json"]);
    source.seed({
      tags: { "kit@0.2.0": "head-1" },
      diffs: { "head-1..head-2": ["packages/kit/package.json"] },
    });
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });

    await expect(port.decide(context, input)).resolves.toMatchObject({
      action: "ship",
      kind: "publish",
    });
  });

  it("given code changed since the tag's commit, when it decides, then it publishes from the tag, not this checkout", async () => {
    const { context, input, port, shell, source } = decideWorld(["packages/kit/package.json"]);
    source.seed({
      tags: { "kit@0.2.0": "head-1" },
      diffs: { "head-1..head-2": ["packages/kit/package.json", "packages/kit/src/index.ts"] },
    });
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });

    await expect(port.decide(context, input)).resolves.toMatchObject({
      action: "ship",
      kind: "publish",
      fromTag: true,
    });
  });
});

describe("whether a version is live on npm", () => {
  it("given the version is published and on its dist-tag, when asked, then it is live", async () => {
    const { context, input, port, shell } = decideWorld();
    shell.seed(VIEW, { stdout: "0.2.0" });
    shell.seed(DIST_TAGS, { stdout: JSON.stringify({ latest: "0.2.0" }) });

    await expect(port.live(context, input)).resolves.toBe(true);
  });

  it("given the version is published but its dist-tag names another, when asked, then it is not live", async () => {
    const { context, input, port, shell } = decideWorld();
    shell.seed(VIEW, { stdout: "0.2.0" });
    shell.seed(DIST_TAGS, { stdout: JSON.stringify({ latest: "0.1.0" }) });

    await expect(port.live(context, input)).resolves.toBe(false);
  });

  it("given npm cannot find the version though its dist-tag names it, when asked, then it is not live", async () => {
    const { context, input, port, shell } = decideWorld();
    shell.seed(VIEW, { status: 1, stderr: "npm error code E404" });
    shell.seed(DIST_TAGS, { stdout: JSON.stringify({ latest: "0.2.0" }) });

    await expect(port.live(context, input)).resolves.toBe(false);
  });
});
