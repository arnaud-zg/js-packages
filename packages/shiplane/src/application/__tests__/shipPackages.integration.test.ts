import { describe, expect, it } from "vitest";

import type { DeployFlow } from "../../domain/environment";
import type { ReleaseModule } from "../../modules/module";
import { shipPackages } from "../shipPackages";
import { branchWorld, kit, lib, LIB_MANIFEST, manifest, web } from "./releaseBranchWorld";

// `shiplane ship --channel latest`: released packages tagged when they are not, then published.

/** The merged release PR that moved lib to 1.2.0 and kit to 0.4.0. */
const RELEASE = { sha: "r1", subject: "chore(release): lib v1.2.0 and kit v0.4.0" };

/**
 * lib and kit released on main, neither tagged yet, and a web app beside them. On a runner when
 * `ci`; --yes unless a person is there to answer.
 */
const latestWorld = ({
  ci = false,
  yes = true,
  appFlow,
}: { ci?: boolean; yes?: boolean; appFlow?: DeployFlow } = {}) => {
  const made = branchWorld({
    interactive: !yes,
    units: [lib, kit, web],
    pending: [],
    files: {
      "packages/lib/package.json": LIB_MANIFEST,
      "packages/kit/package.json": manifest({ name: "@acme/ui-kit", version: "0.4.0" }),
    },
  });
  made.source.seed({
    position: { branch: "main", head: RELEASE.sha, originMain: RELEASE.sha },
    versionCommits: { "packages/lib@1.2.0": RELEASE, "packages/kit@0.4.0": RELEASE },
  });
  const context = {
    ...made.context,
    release: { ...made.context.release, ...(appFlow ? { appFlow } : {}) },
    options: { yes, ci },
  };
  return { ...made, context };
};

const published = (shell: { calls: { command: string; args: string[] }[] }) =>
  shell.calls
    .filter(({ command, args }) => command === "echo" && args[0] === "publish")
    .map(({ args }) => args.slice(1).join(" "));

const tagged = (source: ReturnType<typeof latestWorld>["source"]) =>
  source.received.flatMap((event) => (event.type === "tag" ? [event.name] : []));

/** Where the registry was asked what to publish, in order. */
const decidedOn = (registry: ReturnType<typeof latestWorld>["registry"]) =>
  registry.fake.received
    .filter(({ stage }) => stage === "decide")
    .map((asked) => asked.environment);

/** Each package's module asks one sign-in per package it publishes: `whoami <unit>`. */
const signInPerPackage = (
  context: ReturnType<typeof latestWorld>["context"],
  change: (module: ReleaseModule) => Partial<ReleaseModule> = () => ({}),
) => ({
  ...context,
  release: {
    ...context.release,
    modules: context.release.modules.map((module) =>
      module.name === "published-package"
        ? {
            ...module,
            requirements: (units: readonly { name: string }[] = []) =>
              units.map(({ name }) => ({
                label: `registry for ${name}`,
                check: { command: "whoami", args: [name] },
              })),
            ...change(module),
          }
        : module,
    ),
  },
});

const signInsChecked = (shell: { calls: { command: string; args: string[] }[] }) =>
  shell.calls.filter(({ command }) => command === "whoami").map(({ args }) => args[0]);

describe("Feature: publishing released packages to latest", () => {
  it("given two released packages, when latest ships, then both are tagged and published", async () => {
    // given
    const { context, shell, source } = latestWorld();

    // when
    const done = await shipPackages(context, []);

    // then
    expect(done).toBe(true);
    expect(tagged(source)).toEqual(["lib@1.2.0", "kit@0.4.0"]);
    expect(published(shell)).toEqual(["@acme/lib 1.2.0", "@acme/ui-kit 0.4.0"]);
  });

  it("given kit named, when latest ships, then only kit is tagged and published", async () => {
    // given
    const { context, shell, source } = latestWorld();

    // when
    const done = await shipPackages(context, ["kit"]);

    // then
    expect(done).toBe(true);
    expect(tagged(source)).toEqual(["kit@0.4.0"]);
    expect(published(shell)).toEqual(["@acme/ui-kit 0.4.0"]);
  });
});

describe("Feature: latest publishes packages only", () => {
  it("given an app and an unknown name, when latest ships, then it names both and nothing runs", async () => {
    // given
    const { context, output, shell, source } = latestWorld();

    // when
    const done = await shipPackages(context, ["lib", "web", "nope"]);

    // then
    expect(done).toBe(false);
    expect(output.text).toContain("Not a package: web, nope: latest publishes packages only.");
    expect(source.received).toEqual([]);
    expect(shell.calls).toEqual([]);
  });

  it("given a person at the terminal and CI able to publish, when latest ships, then it publishes from this machine without asking where", async () => {
    // given
    const { context, prompter, shell, source, ci } = latestWorld({ yes: false });
    source.seed({ files: { "main:ci/ship.yml": "latest" } });
    prompter.answer(true, true);

    // when
    const done = await shipPackages(context, ["lib"]);

    // then
    expect(done).toBe(true);
    expect(prompter.asked).not.toContain("Where should lib@1.2.0 publish from?");
    expect(ci.received).toEqual([]);
    expect(published(shell)).toEqual(["@acme/lib 1.2.0"]);
  });
});

describe("Feature: latest reports failure when nothing shipped", () => {
  it("given the tag cannot be written, when latest ships, then it fails and nothing publishes", async () => {
    // given
    const { context, shell, source } = latestWorld();
    source.failAt("tag", 1, new Error("tag refused"));

    // when
    const done = await shipPackages(context, ["lib"]);

    // then
    expect(done).toBe(false);
    expect(published(shell)).toEqual([]);
  });

  it("given the publish exits with 1, when latest ships on a runner, then it fails and users are never shipped", async () => {
    // given
    const { context, shell, registry } = latestWorld({ ci: true });
    shell.seed("echo publish", { status: 1 });

    // when
    const done = await shipPackages(context, ["lib"]);

    // then
    expect(done).toBe(false);
    expect(decidedOn(registry)).toEqual(["preview"]);
  });

  it("given the publish where users are exits with 1, when latest ships on a runner, then it fails", async () => {
    // given
    const { context, shell, registry } = latestWorld({ ci: true });
    shell.seed("echo publish", { status: 1 }).seedOnce("echo publish", { status: 0 });

    // when
    const done = await shipPackages(context, ["lib"]);

    // then
    expect(done).toBe(false);
    expect(decidedOn(registry)).toEqual(["preview", "production"]);
  });
});

describe("Feature: on a runner, latest moves where users are too", () => {
  it.each<[string, string, { ci: boolean; appFlow?: DeployFlow }, string[]]>([
    ["a runner", "preview, then production", { ci: true }, ["preview", "production"]],
    ["this machine", "preview alone", { ci: false }, ["preview"]],
    [
      "a runner and nothing promoted to users",
      "preview alone",
      { ci: true, appFlow: { path: ["preview"], users: null } },
      ["preview"],
    ],
    [
      "a runner and users on the first environment",
      "production once",
      { ci: true, appFlow: { path: ["production"], users: "production" } },
      ["production"],
    ],
  ])("given %s, when latest ships, then it ships to %s", async (_, __, options, environments) => {
    // given
    const { context, registry } = latestWorld(options);

    // when
    const done = await shipPackages(context, ["lib"]);

    // then
    expect(done).toBe(true);
    expect(decidedOn(registry)).toEqual(environments);
  });
});

describe("Feature: on a runner, signing in only for packages the registry lacks", () => {
  it("given lib already on its registry, when latest ships, then only kit's sign-in is checked", async () => {
    // given
    const { context, shell, registry } = latestWorld({ ci: true });
    registry.fake.seed({ published: ["@acme/lib@1.2.0"] });

    // when
    await shipPackages(signInPerPackage(context), []);

    // then
    expect(signInsChecked(shell)).toEqual(["kit"]);
  });

  it("given kit named and nothing on the registry, when latest ships, then only kit's sign-in is checked", async () => {
    // given
    const { context, shell } = latestWorld({ ci: true });

    // when
    await shipPackages(signInPerPackage(context), ["kit"]);

    // then
    expect(signInsChecked(shell)).toEqual(["kit"]);
  });

  it("given a registry that cannot list its versions, when latest ships, then every package's sign-in is checked", async () => {
    // given
    const { context, shell, registry } = latestWorld({ ci: true });
    registry.fake.seed({ published: ["@acme/lib@1.2.0"] });

    // when
    await shipPackages(
      signInPerPackage(context, () => ({ publishedVersions: undefined })),
      [],
    );

    // then
    expect(signInsChecked(shell)).toEqual(["lib", "kit"]);
  });

  it("given a sign-in failing, when latest ships, then nothing is tagged or published", async () => {
    // given
    const { context, shell, source, output } = latestWorld({ ci: true });
    shell.seed("whoami", { status: 1 });

    // when
    const done = await shipPackages(signInPerPackage(context), []);

    // then
    expect(done).toBe(false);
    expect(output.text).toContain("Sign in, then run the workflow again.");
    expect(source.received).toEqual([]);
    expect(published(shell)).toEqual([]);
  });

  it("given this machine, when latest ships, then no sign-in is checked first", async () => {
    // given
    const { context, shell } = latestWorld();

    // when
    await shipPackages(signInPerPackage(context), []);

    // then
    expect(signInsChecked(shell)).toEqual([]);
  });
});
