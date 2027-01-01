import type { Feature, Shipped } from "shiplane/plugin";
import { publishedPackage } from "shiplane/plugin";
import { releaseToEntry, shipTo, testContext, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const BUDGET = testUnit("context-budget", {
  dir: "packages/context-budget",
  file: "packages/context-budget/shiplane.unit.yml",
  packageName: "@acme/context-budget",
  version: "0.2.0",
  module: "published-package",
  options: {
    publishAs: "@acme/context-budget",
    tag: { preview: "next", production: "latest" },
  },
});

const setUp = (unit = BUDGET) => {
  const world = testContext({
    units: [unit],
    modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
  });
  world.source.seed({ tags: { "context-budget@0.2.0": "head-1" } });
  return world;
};

const notOnRegistry = { status: 1, stderr: "npm error code E404" };

describe("publishing a package to npm by default", () => {
  const PLAIN = testUnit("context-budget", {
    dir: "packages/context-budget",
    file: "packages/context-budget/shiplane.unit.yml",
    packageName: "context-budget",
    version: "0.2.0",
    module: "published-package",
  });

  it("given a released version npm does not have, when it ships, then it is published straight under latest", async () => {
    const { context, shell, prompter } = setUp(PLAIN);
    shell.seed("npm view context-budget@0.2.0 version", notOnRegistry);
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(shell.calls.find(({ args }) => args[0] === "publish")).toMatchObject({
      command: "npm",
      args: ["publish", "./.shiplane-stage.tgz", "--access", "public", "--tag", "latest"],
    });
  });

  it("given the version is already latest on npm, when production ships, then nothing runs and it says so", async () => {
    const { context, shell, prompter, output } = setUp(PLAIN);
    shell.seed("npm view context-budget@0.2.0 version", { stdout: "0.2.0" });
    shell.seed("npm view context-budget dist-tags", {
      stdout: JSON.stringify({ latest: "0.2.0" }),
    });
    prompter.answer("production");

    expect(await shipTo(context, "production", {})).toBe(true);

    expect(shell.calls.map(({ args }) => args[0])).toEqual(["view", "view"]);
    expect(output.text).toContain("on npm under latest");
  });
});

describe("publishing a package to npm under next, then latest", () => {
  it("given a released version npm does not have, when it ships to preview, then it is published under next with its public name, put back after", async () => {
    const { context, shell, prompter } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    const writes = shell.calls
      .map(({ command, args }) => [command, ...args].join(" "))
      .filter((line) => !line.startsWith("npm view") && !line.startsWith("git remote"));
    expect(writes).toEqual([
      "npm pkg set name=@acme/context-budget",
      "pnpm run --if-present prepublishOnly",
      "pnpm pack --out .shiplane-stage.tgz",
      "npm publish ./.shiplane-stage.tgz --access public --tag next",
      "rm -f .shiplane-stage.tgz",
      "npm pkg set name=@acme/context-budget",
    ]);
    expect(prompter.asked).not.toContain("How should context-budget@0.2.0 ship to preview?");
  });

  it("given the publish fails, when it ships, then the package name is put back anyway", async () => {
    const { context, shell, prompter } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    shell.seed("npm publish", { status: 1 });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(false);

    expect(shell.calls.at(-1)?.args).toEqual(["pkg", "set", "name=@acme/context-budget"]);
  });

  it("given npm wants a one-time code, when it ships, then a code typed in the terminal retries the publish", async () => {
    const { context, shell, prompter } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    shell.seedOnce("npm publish", { status: 1, stderr: "npm error code EOTP" });
    prompter.answer(true, "123456");

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(prompter.asked).toContain("npm one-time code");
    const publishes = shell.calls.filter(({ args }) => args[0] === "publish");
    expect(publishes.map(({ env }) => env)).toEqual([undefined, { NPM_CONFIG_OTP: "123456" }]);
  });

  it("given npm wants a one-time code and no code is typed, when it ships, then it says nothing was published and names --otp", async () => {
    const { context, shell, prompter, output } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    shell.seed("npm publish", { status: 1, stderr: "npm error code EOTP" });
    prompter.answer(true, "");

    expect(await shipTo(context, "preview", {})).toBe(false);

    expect(output.text).toContain("npm wants a one-time code, so nothing was published");
    expect(output.text).toContain("shiplane --otp <code>");
  });

  it("given the version is published and next points at it, when it ships to preview, then nothing runs", async () => {
    const { context, shell, output } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", { stdout: "0.2.0" });
    shell.seed("npm view @acme/context-budget dist-tags", {
      stdout: JSON.stringify({ latest: "0.1.0", next: "0.2.0" }),
    });

    await shipTo(context, "preview", {});

    expect(shell.calls.map(({ args }) => args[0])).toEqual(["view", "view"]);
    expect(output.text).toContain("on npm under next");
  });

  it("given a released version npm does not have, when it ships to preview from this machine, then the code host records its tag there", async () => {
    const { context, shell, prompter, host } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    prompter.answer(true);

    await shipTo(context, "preview", {});

    expect(host.received).toContainEqual({
      type: "record",
      ref: "context-budget@0.2.0",
      destination: "npm/preview",
      url: "https://www.npmjs.com/package/@acme/context-budget/v/0.2.0",
    });
  });

  it("given the code host refuses the record, when it publishes, then nothing publishes and the ship fails", async () => {
    const { context, shell, prompter, host, output } = setUp();
    host.failRecord(new Error("HTTP 403: Resource not accessible"));
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(false);

    expect(shell.calls.some(({ args }) => args[0] === "publish")).toBe(false);
    expect(output.text).toContain(
      "context-budget@0.2.0 on preview: deploy record not saved, so nothing shipped: HTTP 403: Resource not accessible",
    );
  });

  it("given preview published it, when production ships, then latest moves to it without publishing again", async () => {
    const { context, shell, prompter } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", { stdout: "0.2.0" });
    shell.seed("npm view @acme/context-budget dist-tags", {
      stdout: JSON.stringify({ latest: "0.1.0", next: "0.2.0" }),
    });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(shell.calls.at(-1)).toMatchObject({
      command: "npm",
      args: ["dist-tag", "add", "@acme/context-budget@0.2.0", "latest"],
    });
  });

  it("given npm answers the dist-tags with a warning instead of JSON, when production ships, then latest is moved to it as if no tag were set", async () => {
    const { context, shell, prompter } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", { stdout: "0.2.0" });
    shell.seed("npm view @acme/context-budget dist-tags", {
      stdout: "npm warn config production Use `--omit=dev` instead.\n",
    });
    prompter.answer("production", true);

    await shipTo(context, "production", {});

    expect(shell.calls.at(-1)).toMatchObject({
      command: "npm",
      args: ["dist-tag", "add", "@acme/context-budget@0.2.0", "latest"],
    });
  });

  it("given production and a version npm never got, when it ships, then it says to release it to preview first", async () => {
    const { context, shell, prompter, output } = setUp();
    shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    prompter.answer("production");

    await shipTo(context, "production", {});

    expect(shell.calls.some(({ args }) => args[0] === "publish")).toBe(false);
    expect(output.text).toContain("not on npm yet: ship it to preview first");
  });
});

describe("recognising a package to publish", () => {
  it("given a public package with a bin, when init looks at it, then npm is found", () => {
    const detection = npmPackageRegistry().detect?.({
      dir: "packages/context-budget",
      name: "context-budget",
      files: ["package.json"],
      has: () => true,
      read: () =>
        JSON.stringify({ name: "context-budget", bin: { "context-budget": "dist/cli.js" } }),
    });

    expect(detection).toMatchObject({ certainty: "found", reason: "package.json, public, bin" });
  });

  it("given a private package, when init looks at it, then npm does not claim it", () => {
    const detection = npmPackageRegistry().detect?.({
      dir: "packages/ui",
      name: "ui",
      files: ["package.json"],
      has: () => true,
      read: () => JSON.stringify({ name: "@acme/ui", private: true, exports: "./src/index.ts" }),
    });

    expect(detection).toBeNull();
  });
});

describe("where a package stands, read from npm", () => {
  const PUBLISHED = testUnit("agent-context-budget", {
    dir: "packages/agent-context-budget",
    packageName: "agent-context-budget",
    version: "0.1.0",
    module: "published-package",
  });

  const setUpStatus = (distTags: Record<string, string>) => {
    const world = testContext({
      units: [PUBLISHED],
      modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
    });
    world.source.seed({ tags: { "agent-context-budget@0.1.0": "t1" } });
    world.shell.seed("npm view agent-context-budget@0.1.0 version", { stdout: "0.1.0" });
    world.shell.seed("npm view agent-context-budget dist-tags", {
      stdout: JSON.stringify(distTags),
    });
    return world;
  };

  it("given the tagged version is latest on npm and no deploy record, when a release runs, then nothing is left to release", async () => {
    const { context, output, prompter } = setUpStatus({ latest: "0.1.0" });

    await releaseToEntry(context);

    expect(prompter.asked).toEqual([]);
    expect(output.text).toContain("Nothing to release live.");
  });

  it("given the tagged version is not on npm, when a release runs, then it is offered to publish", async () => {
    const { context, shell, prompter } = setUpStatus({});
    prompter.answer(null);
    shell.seedOnce("npm view agent-context-budget@0.1.0 version", notOnRegistry);

    await releaseToEntry(context);

    const [question = ""] = prompter.asked;
    expect(prompter.groups[question]?.flatMap(({ choices }) => choices)).toEqual([
      expect.objectContaining({ value: "agent-context-budget", disabled: false }),
    ]);
  });
});

describe("what a feature reads of a package npm shipped", () => {
  it("given a package published under its own name, when it ships, then features read that name and its npm page", async () => {
    const seen: Shipped[] = [];
    const spy: Feature = {
      type: "feature",
      name: "spy",
      adapters: [],
      options: {},
      requirements: () => [],
      afterShip: (_context, shipped) => {
        seen.push(...shipped);
        return Promise.resolve([]);
      },
    };
    const world = testContext({
      units: [BUDGET],
      modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
      features: () => [spy],
    });
    world.source.seed({ tags: { "context-budget@0.2.0": "head-1" } });
    world.shell.seed("npm view @acme/context-budget@0.2.0 version", notOnRegistry);
    world.prompter.answer(true);

    await shipTo(world.context, "preview", {});

    expect(seen.map(({ name, page }) => ({ name, page }))).toEqual([
      {
        name: "@acme/context-budget",
        page: {
          label: "npm",
          url: "https://www.npmjs.com/package/@acme/context-budget/v/0.2.0",
        },
      },
    ]);
  });
});
