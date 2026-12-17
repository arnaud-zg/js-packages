import { describe, expect, it } from "vitest";

import { shipTo } from "../ship";
import { tryBranch } from "../tryBranch";
import {
  BRANCH,
  branchWorld,
  HEAD,
  kit,
  lib,
  LIB_MANIFEST,
  manifest,
  TAG,
} from "./releaseBranchWorld";

const WHAT = "What do you want to try?";
const ASK = "Where should lib publish from?";
const FILE = "ci/ship.yml";

const world = (
  options: { interactive?: boolean; picked?: boolean; offers?: string; pushed?: string } = {},
) => {
  const made = branchWorld({
    units: [lib],
    yes: options.interactive === false,
    interactive: options.interactive ?? true,
  });
  made.source.seed({ files: { [`${BRANCH}:${FILE}`]: options.offers ?? "fake/try fake/preview" } });
  if (options.interactive !== false && !options.picked) made.prompter.answer(["lib"]);
  Object.assign(made.source, { pushedHead: () => Promise.resolve(options.pushed ?? HEAD) });
  return made;
};

describe("Feature: choosing where a try publishes from", () => {
  it("given no via, when the person picks CI, then the workflow runs on the branch and nothing publishes here", async () => {
    const { context, prompter, ci, shell } = world();
    prompter.answer("ci");

    expect(await tryBranch(context)).toBe(true);

    expect(prompter.asked).toEqual([WHAT, ASK]);
    expect(ci.received).toEqual([
      {
        type: "dispatch",
        workflow: "ship.yml",
        ref: BRANCH,
        inputs: { units: "lib", destination: "fake/try" },
      },
    ]);
    expect(shell.calls).toEqual([]);
  });

  it("given no via, when the person picks this machine, then it publishes here", async () => {
    const { context, prompter, ci, distTags } = world();
    prompter.answer("local");

    expect(await tryBranch(context)).toBe(true);

    expect(ci.received).toEqual([]);
    expect(distTags).toEqual([TAG]);
  });

  it("given the person cancels, when asked, then nothing runs", async () => {
    const { context, prompter, ci, shell } = world();
    prompter.answer(null);

    expect(await tryBranch(context)).toBe(true);

    expect(ci.received).toEqual([]);
    expect(shell.calls).toEqual([]);
  });

  const hints = (prompter: ReturnType<typeof world>["prompter"]) =>
    prompter.choices[ASK]?.map(({ hint }) => hint);

  it("given this month's minutes, when asked, then they show above the question, with CI recommended", async () => {
    const { context, prompter, output, ci } = world();
    ci.seed({ minutes: { used: 20, included: 2000, left: 1980 } });
    prompter.answer(null);

    await tryBranch(context);

    expect(output.text).toContain("1,980 of 2,000 left · 1% used");
    expect(output.text).not.toContain("This release");
    expect(hints(prompter)).toEqual([expect.any(String), "no Fake CI minutes"]);
    expect(prompter.initials[ASK]).toBe("ci");
  });

  it("given minutes about to run out, when asked, then this machine is recommended", async () => {
    const { context, prompter, ci } = world();
    ci.seed({ minutes: { used: 1960, included: 2000, left: 40 } });
    prompter.answer(null);

    await tryBranch(context);

    expect(prompter.initials[ASK]).toBe("local");
  });

  it("given a pipeline that is free here, when asked, then it says so and shows no minutes", async () => {
    const { context, prompter, output, ci } = world();
    ci.seed({ minutes: { free: "free on standard runners" } });
    prompter.answer(null);

    await tryBranch(context);

    expect(output.text).not.toContain("Fake CI minutes");
    expect(hints(prompter)).toEqual([
      expect.stringMatching(/ · free on standard runners$/),
      undefined,
    ]);
  });

  it("given minutes that cannot be read, when asked, then it warns and still asks", async () => {
    const { context, prompter, output, ci } = world();
    ci.seed({ minutes: { reason: "the token lacks the scope.", url: "https://ci.test/billing" } });
    prompter.answer(null);

    await tryBranch(context);

    expect(output.text).toContain("Fake CI minutes not shown: the token lacks the scope.");
    expect(prompter.asked).toContain(ASK);
  });

  it.each(["ci", "local"] as const)(
    "given via %s in the config, when minutes could show, then they do not",
    async (via) => {
      const { context, output, ci } = world();
      ci.seed({ minutes: { used: 20, included: 2000, left: 1980 } });

      await tryBranch({ ...context, release: { ...context.release, via } });

      expect(output.text).not.toContain("Fake CI minutes");
    },
  );

  it.each(["ci", "local"] as const)(
    "given via %s in the config, when it runs, then where to publish from is not asked",
    async (via) => {
      const { context, prompter, ci } = world();

      await tryBranch({ ...context, release: { ...context.release, via } });

      expect(prompter.asked).toEqual([WHAT]);
      expect(ci.received).toHaveLength(via === "ci" ? 1 : 0);
    },
  );

  it.each([
    [
      "the workflow lacks the place",
      { offers: "fake/preview" },
      "ship.yml does not offer fake/try",
    ],
  ])("given %s, when it runs, then it says so and publishes here", async (_, options, said) => {
    const { context, output, distTags } = world(options);

    expect(await tryBranch(context)).toBe(true);

    expect(output.text).toContain(said);
    expect(distTags).toEqual([TAG]);
  });

  it("given --via ci and CI cannot, when it runs, then nothing publishes", async () => {
    const { context, shell } = world({ offers: "fake/preview" });

    expect(await tryBranch(context, { via: "ci" })).toBe(false);

    expect(shell.calls).toEqual([]);
  });

  it("given nobody to ask, when it runs, then it publishes from this machine", async () => {
    const { context, distTags } = world({ interactive: false });

    expect(await tryBranch(context)).toBe(true);

    expect(distTags).toEqual([TAG]);
  });
});

describe("Feature: a try npm wants a one-time code for", () => {
  const EOTP = { status: 1, stderr: "npm error code EOTP" };
  const CODE = "npm one-time code";
  const RERUN = "pnpm shiplane try --otp <code>";
  const publishes = (shell: { calls: { args: string[]; env?: Record<string, string> }[] }) =>
    shell.calls.filter(({ args }) => args[0] === "publish");

  it("given a terminal, when npm wants a code, then the code typed retries the same publish", async () => {
    const { context, prompter, shell } = world();
    shell.seedOnce("echo publish", EOTP);
    prompter.answer("local", "123456");

    expect(await tryBranch(context)).toBe(true);

    expect(prompter.asked).toEqual([WHAT, ASK, CODE]);
    expect(publishes(shell).map(({ env }) => env)).toEqual([
      undefined,
      { NPM_CONFIG_OTP: "123456" },
    ]);
  });

  it("given a terminal, when npm wants a code and the question is cancelled with Ctrl-C, then it fails and names --otp", async () => {
    const { context, prompter, shell, output } = world();
    shell.seed("echo publish", EOTP);
    prompter.answer("local", null);

    expect(await tryBranch(context)).toBe(false);

    expect(output.text).toContain("echo wants a one-time code, so nothing was published");
    expect(output.text).toContain(RERUN);
    expect(output.text).not.toContain("--via ci");
  });

  it("given nobody to ask, when npm wants a code, then it fails and names --otp", async () => {
    const { context, prompter, shell, output } = world({ interactive: false });
    shell.seed("echo publish", EOTP);

    expect(await tryBranch(context)).toBe(false);

    expect(prompter.asked).toEqual([]);
    expect(output.text).toContain(RERUN);
  });

  it("given --otp, when it publishes, then npm reads the code from NPM_CONFIG_OTP", async () => {
    const { context, shell } = world({ interactive: false });
    const withCode = { ...context, options: { ...context.options, otp: "123456" } };

    expect(await tryBranch(withCode)).toBe(true);

    expect(publishes(shell).map(({ env }) => env)).toEqual([{ NPM_CONFIG_OTP: "123456" }]);
  });

  it("given an expired --otp and nobody to ask, when npm refuses it, then it names --otp again", async () => {
    const { context, shell, output } = world({ interactive: false });
    shell.seed("echo publish", EOTP);
    const withCode = { ...context, options: { ...context.options, otp: "000000" } };

    expect(await tryBranch(withCode)).toBe(false);

    expect(output.text).toContain("echo refused the --otp code, so nothing was published");
    expect(output.text).toContain(RERUN);
  });

  it("given another failure, when the publish fails, then --otp is not named", async () => {
    const { context, shell, output } = world({ interactive: false });
    shell.seed("echo publish", { status: 1, stderr: "npm error code E403" });

    expect(await tryBranch(context)).toBe(false);

    expect(output.text).not.toContain("--otp");
  });
});

describe("Feature: one one-time code for a whole try", () => {
  const phased = () => {
    const made = branchWorld({
      units: [lib, kit],
      pending: [
        { name: "@acme/lib", newVersion: "1.3.0" },
        { name: "@acme/ui-kit", newVersion: "0.5.0" },
      ],
      files: {
        "packages/lib/package.json": LIB_MANIFEST,
        "packages/kit/package.json": manifest({ name: "@acme/ui-kit", version: "0.4.0" }),
      },
    });
    const jobs = made.registry.fake.jobs;
    made.registry.fake.jobs = (input) =>
      jobs(input).map((job) => ({
        ...job,
        before: [{ command: "echo", args: ["pack", input.unit.packageName] }],
        local: job.local.map((step) => ({ ...step, alreadyDone: "cannot publish over" })),
      }));
    const lines = () => made.shell.calls.map(({ args }) => args.slice(0, 2).join(" "));
    return { ...made, lines };
  };

  it("given two packages, when they publish, then both are packed before either publishes", async () => {
    const { context, lines } = phased();

    expect(await tryBranch(context)).toBe(true);

    expect(lines()).toEqual([
      "pack @acme/lib",
      "pack @acme/ui-kit",
      "publish @acme/lib",
      "publish @acme/ui-kit",
    ]);
  });

  it("given a version npm already holds, when a rerun publishes it again, then it counts as done", async () => {
    const { context, shell } = phased();
    shell.seed("echo publish @acme/lib", {
      status: 1,
      stderr: "npm error You cannot publish over the previously published versions",
    });

    expect(await tryBranch(context)).toBe(true);
  });
});

describe("Feature: publishing released packages", () => {
  const released = () => {
    // Its scope is given, so what to ship is not asked.
    const made = world({ picked: true });
    made.source.seed({
      tags: { "lib@1.2.0": "head" },
      files: { [`lib@1.2.0:${FILE}`]: "fake/preview" },
    });
    return made;
  };

  it("given the person picks CI, when the release ships, then one run publishes it from its tag", async () => {
    const { context, prompter, ci, shell } = released();
    prompter.answer("ci", true);

    expect(await shipTo(context, "preview", { scope: new Set(["lib"]) })).toBe(true);

    expect(ci.received).toMatchObject([
      { ref: "lib@1.2.0", inputs: { units: "lib", destination: "fake/preview" } },
    ]);
    expect(shell.calls).toEqual([]);
  });
});
