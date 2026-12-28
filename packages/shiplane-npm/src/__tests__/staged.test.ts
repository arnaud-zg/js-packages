import { publishedPackage } from "shiplane/plugin";
import { shipTo, TEST_FLOW, testContext, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { catalog } from "../catalog";
import { npmPackageRegistry } from "../npm-package-registry.adapter";

const kitWith = (options: Record<string, unknown> = {}) =>
  testUnit("kit", {
    dir: "packages/kit",
    packageName: "kit",
    version: "0.2.0",
    module: "published-package",
    options,
  });

const LIST = "npx --yes npm@^11.15.0 stage list";
const STAGE = "npx --yes npm@^11.15.0 stage publish";

const setUp = (options: Record<string, unknown> = {}) => {
  const world = testContext({
    units: [kitWith(options)],
    modules: [publishedPackage({ packageRegistry: npmPackageRegistry({ staged: true }) })],
  });
  world.source.seed({ tags: { "kit@0.2.0": "head-1" } });
  world.shell.seed("npm view", { status: 1, stderr: "npm error code E404" });
  const ran = () => world.shell.calls.map(({ command, args }) => [command, ...args].join(" "));
  return { ...world, ran };
};

describe("staging a package on npm", () => {
  it("given a version npm does not have, when it ships, then pnpm packs it, npm stages the tarball and the tarball is removed", async () => {
    const { context, shell, prompter, ran } = setUp();
    shell.seed(LIST, { stdout: "[]" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(ran().slice(-4)).toEqual([
      "pnpm run --if-present prepublishOnly",
      "pnpm pack --out .shiplane-stage.tgz",
      `${STAGE} ./.shiplane-stage.tgz --access public --tag latest`,
      "rm -f .shiplane-stage.tgz",
    ]);
  });

  it("given a version it stages, when it ships, then it says the version waits for approval instead of shipping on its own", async () => {
    const { context, shell, prompter, output } = setUp();
    shell.seed(LIST, { stdout: "[]" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(output.text).toContain(
      "kit@0.2.0 is not out yet: approve kit@0.2.0 on npmjs.com to publish it under latest.",
    );
    expect(output.text).not.toContain("on their own");
  });

  it("given the version waits for approval, when it ships again, then nothing is uploaded and it says to approve it", async () => {
    const { context, shell, output, ran } = setUp();
    shell.seed(LIST, { stdout: JSON.stringify([{ version: "0.2.0" }]) });

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(ran().some((line) => line.startsWith(STAGE))).toBe(false);
    expect(output.text).toContain("staged on npm: approve it on npmjs.com");
  });

  it.each([
    ["another version waits", { stdout: JSON.stringify([{ version: "0.1.0" }]) }],
    ["npm cannot list, as with an OIDC token", { status: 1 }],
    ["npm answers no JSON", { stdout: "npm notice" }],
  ])("given %s, when it ships, then the version is staged", async (_, reply) => {
    const { context, shell, prompter, ran } = setUp();
    shell.seed(LIST, reply);
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(ran().some((line) => line.startsWith(STAGE))).toBe(true);
  });

  it("given staging fails under another name, when it ships, then the ship fails, the tarball is removed and the name put back", async () => {
    const { context, shell, prompter, ran } = setUp({ publishAs: "@acme/kit" });
    shell.seed(LIST, { stdout: "[]" });
    shell.seed(STAGE, { status: 1 });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(false);

    expect(ran()).toContain("npm pkg set name=@acme/kit");
    expect(ran().slice(-2)).toEqual(["rm -f .shiplane-stage.tgz", "npm pkg set name=kit"]);
  });

  it("given a test version, when its jobs are built, then it publishes at once", () => {
    const { context, shell } = setUp();
    const jobs = npmPackageRegistry({ staged: true })
      .create({ root: context.release.root, shell })
      .jobs({
        flow: TEST_FLOW,
        unit: kitWith(),
        tag: "kit@0.2.0",
        environment: "preview",
        commit: "head-1",
        defaultBranch: "main",
        options: { access: "public", tag: "latest" },
        distTag: "beta",
      });

    expect(jobs.map(({ local }) => local[0]?.args[0])).toEqual(["publish"]);
  });
});

describe("running shiplane again after staging a release", () => {
  const AWAITS = "approve kit@0.2.0 on npmjs.com to publish it under latest";
  const REFUSED = "Was kit@0.2.0 refused? Ship it again";
  /** The record of a staged release, left in progress an hour ago unless `at` says otherwise. */
  const leftStaged = (at = "2026-10-12T08:00:00Z", environment = "production") => {
    const world = setUp();
    const id = world.host.leave({
      ref: "kit@0.2.0",
      destination: `npm/${environment}`,
      at,
      details: {
        format: 1,
        unit: "kit",
        version: "0.2.0",
        branch: "main",
        environment,
        provider: "npm",
        target: "kit",
        url: null,
        via: "local",
        awaits: AWAITS,
      },
    });
    const staged = () => world.ran().some((line) => line.startsWith(STAGE));
    return { ...world, staged, status: () => world.host.records.get(id)?.status };
  };

  it("given npm lists it as staged, when shiplane runs again, then it counts as done, says nothing and never asks if it was refused", async () => {
    const { context, shell, prompter, output, status } = leftStaged();
    shell.seed(LIST, { stdout: JSON.stringify([{ version: "0.2.0", status: "validating" }]) });
    prompter.answer("production");

    expect(await shipTo(context, "production", {})).toBe(true);

    expect(output.text).not.toContain(`kit@0.2.0 is uploaded: ${AWAITS}`);
    expect(prompter.asked).not.toContain(REFUSED);
    expect(status()).toBe("in-progress");
  });

  it("given it is approved while shiplane reads npm, when it is no longer staged, then it counts as published, not refused", async () => {
    const { context, shell, prompter, output, status } = leftStaged(undefined, "preview");
    // Not published at the first read, out of the stage list by the second: approved in between.
    shell.seedOnce("npm view kit@0.2.0 version", { stdout: "0.2.0\n" });
    shell.seedOnce("npm view kit@0.2.0 version", { status: 1, stderr: "npm error code E404" });
    shell.seed(LIST, { stdout: "[]" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(status()).toBe("success");
    expect(output.text).not.toContain("is gone from npm");
  });

  it("given npm no longer lists it, when shiplane runs again later, then it was refused: its record closes as failed and the same version is staged again, unasked", async () => {
    const { context, shell, prompter, output, status, staged } = leftStaged(undefined, "preview");
    shell.seed(LIST, { stdout: "[]" });
    prompter.answer(true);

    expect(await shipTo(context, "preview", {})).toBe(true);

    expect(output.text).toContain(
      "✗ kit@0.2.0 is gone from npm: refused, or never uploaded. The same version is offered again.",
    );
    expect(prompter.asked).not.toContain(REFUSED);
    expect(status()).toBe("failed");
    expect(staged()).toBe(true);
  });

  it("given npm no longer lists it minutes after the upload, when shiplane runs again, then it asks if it was refused: the upload may be under way", async () => {
    const { context, shell, prompter } = leftStaged("2026-10-12T08:58:00Z");
    shell.seed(LIST, { stdout: "[]" });
    prompter.answer("production", false);

    await shipTo(context, "production", {});

    expect(prompter.asked).toContain(REFUSED);
  });

  it("given npm cannot list what it holds staged, when shiplane runs again, then it asks if it was refused and stages nothing over it", async () => {
    const { context, shell, prompter, output, status, staged } = leftStaged();
    shell.seed(LIST, { status: 1 });
    prompter.answer("production", false);

    await shipTo(context, "production", {});

    expect(prompter.asked).toContain(REFUSED);
    expect(output.text).toContain(`○ kit@0.2.0 waits for you: ${AWAITS}  1h ago`);
    expect(status()).toBe("in-progress");
    expect(staged()).toBe(false);
  });

  it("given it was approved and a later version took latest since, when shiplane runs again, then its record still closes as a success", async () => {
    const { context, shell, prompter, status } = leftStaged();
    prompter.answer("production");
    shell.seed(LIST, { stdout: "[]" });
    shell.seedOnce("npm view kit@0.2.0 version", { stdout: "0.2.0" });
    shell.seedOnce("npm view kit dist-tags", { stdout: JSON.stringify({ latest: "0.3.0" }) });

    await shipTo(context, "production", {});

    expect(status()).toBe("success");
  });

  it("given it was approved, when shiplane runs again, then its record closes as a success", async () => {
    const { context, shell, prompter, status } = leftStaged();
    prompter.answer("production");
    shell.seedOnce("npm view kit@0.2.0 version", { stdout: "0.2.0" });
    shell.seedOnce("npm view kit dist-tags", { stdout: JSON.stringify({ latest: "0.2.0" }) });

    await shipTo(context, "production", {});

    expect(status()).toBe("success");
  });
});

describe("publishing a step's test version with staged on", () => {
  const atStep = (step: string, users: string | null) => {
    const world = setUp();
    world.context.release.appFlow = { path: [step], users };
    world.context.release.step = {
      name: step,
      test: users === null,
      users: users !== null,
      paths: [step, "public"],
    };
    world.shell.seed(LIST, { stdout: "[]" });
    return world;
  };

  it("given a step before the last, when a package ships there, then npm gets it at once, under the step's name", async () => {
    const { context, prompter, ran } = atStep("staging", null);
    prompter.answer(true);

    expect(await shipTo(context, "staging", {})).toBe(true);

    expect(ran()).toContainEqual(
      expect.stringMatching(/^npm publish .*--access public --tag staging$/),
    );
    expect(ran().some((line) => line.startsWith(STAGE))).toBe(false);
  });

  it("given the last step, when a package ships there, then npm stages it under latest for a person to approve", async () => {
    const { context, prompter, ran } = atStep("public", "public");
    prompter.answer("public", true);

    expect(await shipTo(context, "public", {})).toBe(true);

    expect(ran()).toContainEqual(expect.stringMatching(/ stage publish .*--tag latest$/));
  });
});

describe("what staging asks of a runner", () => {
  it("given staged, when its requirements are read, then the runner may mint an OIDC token", () => {
    expect(npmPackageRegistry({ staged: true }).requirements?.(kitWith())).toMatchObject([
      { permissions: { "id-token": "write" } },
    ]);
  });

  it("given no option, when its requirements are read, then it asks no permission", () => {
    expect(npmPackageRegistry().requirements?.(kitWith())[0]?.permissions).toBeUndefined();
  });

  it("given a shiplane.yml naming staged, when its adapter is made, then it keeps the option", () => {
    const [entry] = catalog;

    expect(entry?.make({ staged: true }, {})).toMatchObject({ options: { staged: true } });
  });
});
