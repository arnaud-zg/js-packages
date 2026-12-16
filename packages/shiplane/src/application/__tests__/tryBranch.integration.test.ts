import { describe, expect, it } from "vitest";

import type { WorldUnit } from "./pathWorld";
import { promoteRelease, startRelease } from "../releaseOnPath";
import { tryBranch } from "../tryBranch";
import { pathWorld } from "./pathWorld";

// `shiplane try` on a branch: packages under its own tag, sites at its own address, other apps on
// the one place their unit file names `try`.

const PATH = ["staging", "production"];
const ON = { via: "local" } as const;
const HEAD = "a1b2c3d4e5f6";
const api = (
  service: WorldUnit["service"] = { staging: "api-s", production: "api", try: "api-t" },
) => ({ name: "api", service }) satisfies WorldUnit;
const sdk = { name: "sdk", package: true } satisfies WorldUnit;
const site = { name: "site", site: true } satisfies WorldUnit;

const on = (
  branch: string,
  units: readonly WorldUnit[],
  options?: { yes?: boolean; interactive?: boolean },
) => {
  const world = pathWorld(PATH, units, options);
  const at = (name: string, head = HEAD) => {
    world.source.seed({ position: { branch: name, head, originMain: "c1" } });
    world.context.services.sourceControl.pushedHead = () => Promise.resolve(head);
  };
  at(branch);
  const ran = () => world.shell.shielded.filter((line) => line.startsWith("echo"));
  return { ...world, at, ran };
};

describe("Feature: trying one unit of a branch", () => {
  it("given a package, when its branch is tried, then it goes out under the branch's tag, with no git tag and its changeset still pending", async () => {
    const world = on("feat/login", [sdk]);
    const before = await world.source.tags();

    world.prompter.answer(["sdk"]);
    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(true);
    expect(world.output.text).toContain("sdk@1.3.0-feat-login.a1b2c3d is live");
    expect(world.output.text).toContain("npm i @acme/sdk@feat-login");
    expect(world.output.text).toContain("Temporary: it can't be promoted.");
    expect(world.shipped()).toEqual([`${HEAD} fake/try success`]);
    expect(await world.source.tags()).toEqual(before);
    expect(world.versioning.applied).toEqual([]);
    expect(world.files.read("apps/sdk/package.json")).toContain('"version": "1.2.0"');
  });

  it("given a site, when its branch is tried, then it has the branch's own address, kept in its record and posted once on the pull request", async () => {
    const world = on("feat/login", [site]);
    const pr = { number: 51, url: "https://host.test/acme/repo/pull/51", head: HEAD };
    world.host.seed({ openPrs: [{ branch: "feat/login", pr }] });

    world.prompter.answer(["site"]);
    await tryBranch(world.context, ON);

    expect(world.output.text).toContain("site is live      https://feat-login.acme-site.test");
    expect(world.output.text).toContain("Posted on PR #51.");
    const [record] = [...world.host.records.values()].slice(-1);
    expect(record?.details).toMatchObject({
      branch: "feat/login",
      environment: "try",
      url: "https://feat-login.acme-site.test",
    });
    const comments = world.host.received.filter(({ type }) => type === "upsert-comment");
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({
      body: expect.stringContaining("https://feat-login.acme-site.test") as string,
    });
  });

  it.each([["staging"], ["main"], ["latest"]])(
    "given a branch called %s, when it is tried, then it never takes the name of a step or of what users install",
    async (branch) => {
      const world = on(branch, [sdk]);

      world.prompter.answer(["sdk"]);
      await tryBranch(world.context, ON);

      expect(world.output.text).not.toContain(`npm i @acme/sdk@${branch}\n`);
      expect(world.output.text).toMatch(/npm i @acme\/sdk@(try|branch)-/);
    },
  );

  it("given nothing pending, when the branch is tried, then it says how to add a changeset and ships nothing", async () => {
    const world = on("feat/login", [{ ...sdk, bump: null }]);

    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(true);
    expect(world.output.text).toContain("Nothing to try: there is no pending changeset.");
    expect(world.shipped()).toEqual([]);
  });

  it("given the publish fails, when the branch is tried, then it fails, says nothing is live and puts package.json back", async () => {
    const world = on("feat/login", [sdk]);
    world.shell.seedOnce("echo", { status: 1 });

    world.prompter.answer(["sdk"]);
    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(false);
    expect(world.output.text).not.toContain("is live");
    expect(world.files.read("apps/sdk/package.json")).toContain('"version": "1.2.0"');
  });

  it("given a dry run, when the branch is tried, then it shows where each unit would go and ships nothing", async () => {
    const world = on("feat/login", [sdk, site]);

    const ok = await tryBranch(world.context, { dryRun: true });

    expect(ok).toBe(true);
    expect(world.output.text).toContain("sdk@1.3.0-feat-login.a1b2c3d would go to");
    expect(world.ran()).toEqual([]);
    expect(world.shipped()).toEqual([]);
  });
});

describe("Feature: a place branches share", () => {
  it("given the place is free, when the branch is tried, then it goes there, never to a step's", async () => {
    const world = on("feat/login", [api()]);

    world.prompter.answer(["api"]);
    await tryBranch(world.context, ON);

    expect(world.output.text).toContain("api is live      https://api-t.host.test");
    expect(world.ran()).toEqual([expect.stringContaining("echo deploy api-t ")]);
  });

  it.each([
    [["api"], 2],
    [[], 1],
  ])(
    "given another branch is there, when the person picks %j, then the list says what it replaces and %i tries shipped",
    async (picked, count) => {
      const world = on("feat/search", [api()]);
      world.prompter.answer(["api"]);
      await tryBranch(world.context, ON);
      world.at("feat/login", "b2c3d4e5f6a7");
      world.prompter.answer(picked);

      await tryBranch(world.context, ON);

      expect(world.prompter.groups["What do you want to try?"]?.[0]?.choices[0]?.hint).toMatch(
        /^api-t, replaces feat\/search from /,
      );
      expect(world.shipped()).toHaveLength(count);
    },
  );

  it("given another branch is there and nobody to ask, when the branch is tried with --yes, then that try stays up", async () => {
    const world = on("feat/search", [api()], { yes: true });
    await tryBranch(world.context, ON);
    world.at("feat/login", "b2c3d4e5f6a7");

    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(false);
    expect(world.output.text).toContain(
      "api-t runs feat/search, and a person agrees to replace it",
    );
    expect(world.shipped()).toHaveLength(1);
  });

  it.each([
    ["no test place, add `try`", "api"],
    ["its `try` is the same place as production", { staging: "s", production: "api", try: "api" }],
  ])(
    "given a unit file where %s, when the branch is tried, then api is left out",
    async (why, service) => {
      const world = on("feat/login", [api(service)]);

      const ok = await tryBranch(world.context, ON);

      expect(ok).toBe(false);
      expect(world.output.text).toContain(`api left out: ${why}`);
      expect(world.ran()).toEqual([]);
    },
  );
});

describe("Feature: trying everything, and cleaning up", () => {
  it("given a package, a site and an api, when the person keeps two, then only those ship", async () => {
    const world = on("feat/login", [sdk, site, api()]);
    world.prompter.answer(["sdk", "site"]);

    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(true);
    expect(world.asked).toEqual(["What do you want to try?"]);
    expect(world.shipped()).toHaveLength(2);
  });

  it("given a merged branch whose try is up, when another is tried, then it offers to remove it once, and it is gone", async () => {
    const world = on("feat/search", [sdk]);
    world.prompter.answer(["sdk"]);
    await tryBranch(world.context, ON);
    world.host.seed({ endedPrs: { "feat/search": { how: "merged", at: "2026-10-09T09:00:00Z" } } });
    world.at("feat/login", "b2c3d4e5f6a7");
    world.prompter.answer(true, ["sdk"], ["sdk"]);

    await tryBranch(world.context, ON);
    await tryBranch(world.context, ON);

    expect(world.output.text).toContain("feat/search was merged 3d ago. Its try is still up: sdk.");
    expect(world.asked).toEqual([
      "What do you want to try?",
      "Remove it?",
      "What do you want to try?",
      "What do you want to try?",
    ]);
    expect(world.ran()).toContain("echo untag @acme/sdk feat-search");
  });

  it("given a try that cannot be removed, when it is cleaned, then it says so and the new try still ships", async () => {
    const world = on("feat/search", [sdk]);
    world.prompter.answer(["sdk"]);
    await tryBranch(world.context, ON);
    world.host.seed({ endedPrs: { "feat/search": { how: "closed", at: "2026-10-09T09:00:00Z" } } });
    world.at("feat/login", "b2c3d4e5f6a7");
    world.prompter.answer(true, ["sdk"]);
    world.shell.seedOnce("echo untag", { status: 1 });

    const ok = await tryBranch(world.context, ON);

    expect(ok).toBe(true);
    expect(world.output.text).toContain("Could not remove sdk of feat/search");
  });
});

describe("Feature: a try stays outside the release path", () => {
  it("given a branch was tried, when main is promoted, then no step counts as having run it", async () => {
    const world = on("feat/login", [sdk]);
    world.prompter.answer(["sdk"]);
    await tryBranch(world.context, ON);
    world.at("main", "c1");
    world.prompter.answer(false);

    await promoteRelease(world.context, ON);

    expect(world.output.text).toContain("Nothing can go to production yet");
    expect(world.shipped()).toHaveLength(1);
  });

  it("given a feature branch, when shiplane runs, then it offers to try the branch", async () => {
    const world = on("feat/login", [sdk]);
    world.prompter.answer("try", ["sdk"]);

    const ok = await startRelease(world.context, ON);

    expect(ok).toBe(true);
    expect(world.shipped()).toEqual([`${HEAD} fake/try success`]);
  });

  it("given a try through the CI pipeline, when it starts, then each platform gets one run on the branch, recorded first", async () => {
    const world = on("feat/login", [sdk]);
    const workflow = world.context.services.ciPipeline.workflowFile?.("ship.yml") ?? "";
    world.source.seed({ files: { [`feat/login:${workflow}`]: "fake/try" } });

    world.prompter.answer(["sdk"]);
    const ok = await tryBranch(world.context, { via: "ci" });

    expect(ok).toBe(true);
    expect(world.ci.received).toEqual([
      expect.objectContaining({
        ref: "feat/login",
        inputs: { units: "sdk", destination: "fake/try" },
      }),
    ]);
    expect(world.shipped()).toEqual([`${HEAD} fake/try in-progress`]);
  });
});
