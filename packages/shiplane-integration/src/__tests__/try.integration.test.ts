import { flyServerHosting } from "@shiplane/fly";
import { npmPackageRegistry } from "@shiplane/npm";
import { backendService, publishedPackage } from "shiplane/plugin";
import {
  changesetText,
  MemoryFiles,
  planFrom,
  testContext,
  testUnit,
  tryBranch,
} from "shiplane/testing";
import { describe, expect, it } from "vitest";

const KIT = testUnit("kit", {
  dir: "packages/kit",
  file: "packages/kit/shiplane.unit.yml",
  packageName: "@acme/kit",
  version: "0.5.2",
  module: "published-package",
});

const FLY = {
  app: { preview: "acme-api-preview", production: "acme-api-production" },
  config: { preview: "fly-preview.toml", production: "fly-production.toml" },
};

const API = testUnit("api", {
  version: "0.0.3",
  module: "backend-service",
  options: FLY,
});

const MODULES = [
  publishedPackage({ packageRegistry: npmPackageRegistry() }),
  backendService({ serverHosting: flyServerHosting() }),
];

const CHANGESET = {
  id: "brave-kits-sing",
  summary: "Kits sing",
  releases: [
    { name: "@acme/kit", type: "minor" as const },
    { name: "@acme/api", type: "patch" as const },
  ],
};

const HEAD = "ae08284f00d1";
const ORIGIN_MAIN = "c0ffee1";

const KIT_MANIFEST = '{\n  "name": "@acme/kit",\n  "version": "0.5.2"\n}\n';
const PR = { number: 42, url: "https://host.test/acme/repo/pull/42" };
const PUBLISH = ["publish", "./.shiplane-stage.tgz", "--access", "public", "--tag", "login"];
const MARKER = "<!-- shiplane:branch-release -->";

const setUp = () => {
  const files = new MemoryFiles({
    "packages/kit/package.json": KIT_MANIFEST,
    ".changeset/brave-kits-sing.md": changesetText(
      { "@acme/kit": "minor", "@acme/api": "patch" },
      CHANGESET.summary,
    ),
  });
  const world = testContext({ units: [KIT, API], modules: MODULES, yes: true, files });
  world.versioning.seed({
    pending: [{ id: CHANGESET.id, text: changesetText({ "@acme/kit": "minor" }, "x") }],
    plan: planFrom([CHANGESET], { "@acme/kit": "0.5.2", "@acme/api": "0.0.3" }),
  });
  world.source.seed({
    position: { branch: "feat/login", head: HEAD, originMain: ORIGIN_MAIN },
  });
  world.host.seed({ openPrs: [{ branch: "feat/login", pr: { ...PR } }] });
  // npm has no version of this branch yet.
  world.shell.seed("npm view", { status: 1, stderr: "npm error code E404" });
  // What package.json holds at the moment npm publishes it.
  const published: (string | null)[] = [];
  const attach = world.shell.attach;
  world.shell.attach = (command, args, options) => {
    if (args[0] === "publish") published.push(files.read("packages/kit/package.json"));
    return attach(command, args, options);
  };
  return { ...world, files, published };
};

const tries = async (world: ReturnType<typeof setUp>) =>
  (await world.host.comments([{ repository: "acme/repo", number: PR.number }]))
    .flat()
    .filter((body) => body.includes(MARKER));

describe("Feature: trying a branch, on npm and Fly", () => {
  it("given a package and an app with no test place, when the branch is tried, then npm gets it under the branch's tag and git keeps no trace", async () => {
    const world = setUp();
    const before = world.files.all;

    expect(await tryBranch(world.context)).toBe(true);

    expect(world.shell.calls.filter(({ args }) => args[0] === "publish")).toEqual([
      expect.objectContaining({ command: "npm", args: PUBLISH, cwd: "/repo/packages/kit" }),
    ]);
    expect(world.shell.calls.filter(({ args }) => args[0] === "dist-tag")).toEqual([]);
    expect(world.published).toEqual([expect.stringContaining('"version": "0.6.0-login.ae08284"')]);
    expect(world.files.all).toEqual(before);
    expect(world.versioning.applied).toEqual([]);
    expect(world.source.received).toEqual([]);
    expect(world.output.text).toContain("api left out: no test place, add `try` to its");
    expect(await tries(world)).toEqual([
      expect.stringContaining(
        "| kit | `0.6.0-login.ae08284` | `npm i @acme/kit@0.6.0-login.ae08284` |",
      ),
    ]);
  });

  it("given a Fly app named for tries, when the branch is tried, then that app runs it and no step's app does", async () => {
    const world = setUp();
    const shared = {
      ...API,
      options: {
        app: { ...FLY.app, try: "acme-api-try" },
        config: { ...FLY.config, try: "fly-try.toml" },
      },
    };
    world.context.release.units = [shared];

    expect(await tryBranch(world.context)).toBe(true);

    const deploys = world.shell.calls.filter(({ args }) => args[0] === "deploy");
    expect(deploys.map(({ args }) => args.join(" "))).toEqual([
      expect.stringContaining("--app acme-api-try --config apps/api/fly-try.toml"),
    ]);
  });

  it("given a package published under another name, when it is tried, then testers are told to install that name", async () => {
    const world = setUp();
    world.context.release.units = [{ ...KIT, options: { publishAs: "@acme/kit-next" } }];

    await tryBranch(world.context);

    expect(world.output.text).toContain("npm i @acme/kit-next@login");
    expect((await tries(world))[0]).toContain("`npm i @acme/kit-next@0.6.0-login.ae08284`");
  });

  it("given a branch tried once, when a new commit is tried, then the same comment is edited and folds the earlier try", async () => {
    const world = setUp();
    await tryBranch(world.context);
    world.source.seed({
      position: { branch: "feat/login", head: "b1b2b3b4b5", originMain: ORIGIN_MAIN },
    });

    await tryBranch(world.context);

    const comments = await tries(world);
    expect(comments).toHaveLength(1);
    expect(comments[0]).toContain(
      "Built from [`b1b2b3b`](https://host.test/acme/repo/commit/b1b2b3b4b5) on `feat/login`.",
    );
    expect(comments[0]).toContain("Earlier tries (1)");
  });

  it("given npm refuses the publish, when the branch is tried, then package.json is put back and nothing is commented", async () => {
    const world = setUp();
    world.shell.seed("npm publish", { status: 1 });
    const before = world.files.all;

    expect(await tryBranch(world.context)).toBe(false);

    expect(world.files.all).toEqual(before);
    expect(await tries(world)).toEqual([]);
  });
});
