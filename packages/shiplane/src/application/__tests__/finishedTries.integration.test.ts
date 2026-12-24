import { describe, expect, it } from "vitest";

import type { EndedPr } from "../../ports/code-host.port";
import type { WorldUnit } from "./pathWorld";
import { shipTagged } from "../shipStep";
import { tryBranch } from "../tryBranch";
import { pathWorld } from "./pathWorld";

// A branch is tried under what follows its last `/`, and a release takes down the finished tries of its
// sites, unless the config says `cleanTries: false`.

const SITE = { name: "site", site: true } satisfies WorldUnit;
const WEB = { name: "web", site: true } satisfies WorldUnit;
const SPRINT = "product-team/online-shop/sprint-05";
/** The clock of the world says 2026-10-12T09:00Z, and a record starts at 08:50. */
const LATER = "2026-10-12T08:55:00Z";
const MERGED: EndedPr = { how: "merged", at: LATER, into: "main", commit: "m1" };

/** A runner: tries a branch, then releases main to the preview. */
const onRunner = (units: readonly WorldUnit[] = [SITE]) => {
  const world = pathWorld([{ name: "preview", autoRelease: true }, "production"], units, {
    yes: true,
    interactive: false,
  });
  world.context.options.ci = true;
  const at = (branch: string, head: string) =>
    world.source.seed({ position: { branch, head, originMain: "c1" } });
  const tryOn = (branch: string, head = "a1b2c3d4e5f6", names: string[] = ["site"]) => {
    at(branch, head);
    return tryBranch(world.context, { units: names });
  };
  const release = (names: string[] = ["site"]) => {
    at("main", "c1");
    return shipTagged(world.context, "preview", { names, asked: true });
  };
  const removed = () => world.shell.shielded.filter((line) => line.startsWith("echo remove"));
  /** `at` of every try, as if it had shipped that day. */
  const triedOn = (day: string) =>
    world.host.records.forEach((record) => {
      if (record.details?.environment === "try") record.at = day;
    });
  return { ...world, tryOn, release, removed, triedOn };
};

describe("Feature: a try has the name of its sprint", () => {
  it("given a sprint branch, when it is tried twice, then it keeps one address, its own", async () => {
    const { tryOn, output, host } = onRunner();

    expect(await tryOn(SPRINT)).toBe(true);
    expect(await tryOn(SPRINT, "b2c3d4e5f6a7")).toBe(true);

    expect(output.text).toContain("site is live      https://sprint-05.acme-site.test");
    const urls = [...host.records.values()].flatMap(({ details }) => details?.url ?? []);
    expect(new Set(urls)).toEqual(new Set(["https://sprint-05.acme-site.test"]));
  });

  it("given a function in the config, when a branch is tried, then what it returns names it", async () => {
    const { tryOn, output, context } = onRunner();
    context.release.tryName = (branch) => branch.replace("product-team/", "");

    await tryOn("product-team/cart");

    expect(output.text).toContain("https://cart.acme-site.test");
  });

  it("given a function that fails, when a branch is tried, then it says so and ships nothing", async () => {
    const { tryOn, output, context, shipped } = onRunner();
    context.release.tryName = () => {
      throw new Error("no ticket in the branch");
    };

    expect(await tryOn(SPRINT)).toBe(false);

    expect(output.text).toContain("no ticket in the branch");
    expect(shipped()).toHaveLength(0);
  });

  it.each([
    ["product-team/online-shop/preview"],
    ["product-team/online-shop/production"],
    ["product-team/online-shop/main"],
  ])(
    "given %s, when it is tried, then it never takes the address of a step or of main",
    async (branch) => {
      const { tryOn, output } = onRunner();

      await tryOn(branch);

      expect(output.text).toContain(`https://try-${branch.split("/")[2] ?? ""}.acme-site.test`);
    },
  );

  it("given a tag, when it is tried, then its version names it, even with nothing new", async () => {
    const { tryOn, output, source } = onRunner([{ ...SITE, bump: null }]);
    source.seed({ tags: { "site@1.2.0-preview.3": "f0f0f0f0f0f0", "web@9.0.0": "f0f0f0f0f0f0" } });

    expect(await tryOn("HEAD", "f0f0f0f0f0f0")).toBe(true);

    expect(output.text).toContain("https://v1-2-0-preview-3.acme-site.test");
  });

  it("given another branch with the same last part, when it is tried, then the first keeps its address", async () => {
    const { tryOn, output, shipped } = onRunner();
    await tryOn("product-team/online-shop/score");

    expect(await tryOn("design-team/online-shop/score", "b2c3d4e5f6a7")).toBe(false);

    expect(output.text).toContain(
      "https://score.acme-site.test holds product-team/online-shop/score",
    );
    expect(shipped()).toHaveLength(1);
  });

  it("given the other branch is merged, when the second is tried, then it takes the address", async () => {
    const { tryOn, host } = onRunner();
    await tryOn("product-team/online-shop/score");
    host.seed({ endedPrs: { "product-team/online-shop/score": MERGED } });

    expect(await tryOn("design-team/online-shop/score", "b2c3d4e5f6a7")).toBe(true);
  });
});

describe("Feature: a release takes down the finished tries", () => {
  it("given a merged sprint, when its code reaches the preview, then its try is gone, once", async () => {
    const { tryOn, release, removed, host, merge, output } = onRunner();
    await tryOn(SPRINT);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });

    expect(await release()).toBe(true);

    expect(removed()).toEqual(["echo remove acme-site sprint-05"]);
    expect(output.text).toContain(`removed the try site of ${SPRINT}`);
    merge(["site"]);
    await release();
    expect(removed()).toHaveLength(1);
  });

  it("given a sprint merged after what ships, when the preview gets a release, then its try stays", async () => {
    const { tryOn, release, removed, host, source } = onRunner();
    await tryOn(SPRINT);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });
    source.seed({ mergeBases: { "m1...c1": "c0" } });

    await release();

    expect(removed()).toEqual([]);
  });

  it.each<[string, EndedPr | undefined, boolean, number]>([
    ["closed", { how: "closed", at: LATER }, false, 1],
    ["still open", undefined, true, 0],
    ["merged, then tried again", { ...MERGED, at: "2026-10-12T08:00:00Z" }, false, 0],
    ["merged by a host that names no commit", { how: "merged", at: LATER }, false, 0],
  ])(
    "given a pull request %s, when the preview gets a release, then its try is kept or removed as it says",
    async (_state, ended, open, gone) => {
      const { tryOn, release, removed, host } = onRunner();
      await tryOn(SPRINT);
      if (ended) host.seed({ endedPrs: { [SPRINT]: ended } });
      const pr = { number: 51, url: "https://host.test/acme/repo/pull/51", head: "a1" };
      if (open) host.seed({ openPrs: [{ branch: SPRINT, pr }] });

      await release();

      expect(removed()).toHaveLength(gone);
    },
  );

  it.each([
    ["2026-10-11T09:00:00Z", 0],
    ["2026-10-04T09:00:00Z", 1],
  ])(
    "given a try of %s with no pull request, when the preview gets a release, then %i is removed",
    async (day, gone) => {
      const { tryOn, release, removed, triedOn } = onRunner();
      await tryOn("feat/idea");
      triedOn(day);

      await release();

      expect(removed()).toHaveLength(gone);
    },
  );

  it.each([
    ["still open", undefined, 0],
    ["merged into main", MERGED, 1],
  ])(
    "given a story merged into a sprint that is %s, when the preview gets a release, then the sprint decides",
    async (_state, sprint, gone) => {
      const { tryOn, release, removed, host } = onRunner();
      await tryOn("product-team/online-shop/story-7");
      host.seed({
        endedPrs: {
          "product-team/online-shop/story-7": {
            how: "merged",
            at: LATER,
            into: SPRINT,
            commit: "s1",
          },
          ...(sprint ? { [SPRINT]: sprint } : {}),
        },
        openPrs: sprint
          ? []
          : [
              {
                branch: SPRINT,
                pr: { number: 52, url: "https://host.test/a/r/pull/52", head: "s" },
              },
            ],
      });

      await release();

      expect(removed()).toHaveLength(gone);
    },
  );

  it("given the pull request cannot be read, when the release ends, then the try stays, it says so, and the release is fine", async () => {
    const { tryOn, release, removed, triedOn, host, output } = onRunner();
    await tryOn(SPRINT);
    triedOn("2026-09-01T09:00:00Z");
    host.endedPr = () => Promise.reject(new Error("HTTP 403"));

    expect(await release()).toBe(true);

    expect(removed()).toEqual([]);
    expect(output.text).toContain("HTTP 403");
  });

  it("given the host refuses to remove it, when the release ends, then it says so, and the release is fine", async () => {
    const { tryOn, release, host, shell, output } = onRunner();
    await tryOn(SPRINT);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });
    shell.seedOnce("echo remove", { status: 1 });

    expect(await release()).toBe(true);

    expect(output.text).toContain(`Could not remove the try site of ${SPRINT}`);
  });

  it("given the release fails, when it ends, then every try stays", async () => {
    const { tryOn, release, removed, host, shell } = onRunner();
    await tryOn(SPRINT);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });
    shell.seedOnce("echo upload", { status: 1 });

    expect(await release()).toBe(false);

    expect(removed()).toEqual([]);
  });

  it("given two apps, when one is released, then the try of the other stays", async () => {
    const { tryOn, release, removed, host } = onRunner([SITE, WEB]);
    await tryOn(SPRINT, "a1b2c3d4e5f6", ["site", "web"]);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });

    await release(["web"]);

    expect(removed()).toEqual(["echo remove acme-web sprint-05"]);
  });

  it("given a long branch tried before shiplane kept its name, when it is removed, then it is under the name it was cut to", async () => {
    const { tryOn, release, removed, host } = onRunner();
    await tryOn(SPRINT);
    host.records.forEach(({ details }) => {
      if (details) details.under = undefined;
    });
    host.seed({ endedPrs: { [SPRINT]: MERGED } });

    await release();

    expect(removed()).toEqual(["echo remove acme-site product-team-online-shop-spr"]);
  });

  it("given cleanTries is false, when the preview gets a release, then every try stays", async () => {
    const { tryOn, release, removed, host, context } = onRunner();
    context.release.cleanTries = false;
    await tryOn(SPRINT);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });

    await release();

    expect(removed()).toEqual([]);
  });

  it("given a package, when it is released, then its try is left to shiplane try", async () => {
    const { tryOn, release, host, output, shell } = onRunner([{ name: "sdk" }]);
    await tryOn(SPRINT, "a1b2c3d4e5f6", ["sdk"]);
    host.seed({ endedPrs: { [SPRINT]: MERGED } });

    await release(["sdk"]);

    expect(output.text).not.toContain("removed the try");
    expect(shell.shielded.filter((line) => line.includes("dist-tag rm"))).toEqual([]);
  });
});
