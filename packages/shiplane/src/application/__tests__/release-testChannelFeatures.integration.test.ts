import { describe, expect, it } from "vitest";

import type { Feature, Shipped } from "../../modules/module";
import { branchRelease } from "../branchRelease";
import { branchWorld, HEAD } from "./releaseBranchWorld";

// The board's settings travel to its command unseen: a prompt reads as the command alone.
const SETTINGS = { BOARD: '{"board":"acme/1","statuses":{}}' };
const CHECK = { command: "board", args: ["check"], hiddenEnv: SETTINGS };
const SYNC = { command: "board", args: ["sync"], hiddenEnv: SETTINGS };

/** A feature that keeps what each ship hands it, and needs a board in step with its config. */
const boardFeature = ({
  fixAlone = false,
  optional = false,
}: { fixAlone?: boolean; optional?: boolean } = {}) => {
  const handed: Shipped[][] = [];
  const feature: Feature = {
    type: "feature",
    name: "board",
    adapters: [],
    requirements: () => [
      { label: "board statuses match the config", check: CHECK, fix: SYNC, fixAlone, optional },
    ],
    afterShip: (_context, shipped) => {
      handed.push([...shipped]);
      return Promise.resolve([]);
    },
  };
  return { feature, handed };
};

const withFeature = (world: ReturnType<typeof branchWorld>, feature: Feature) => ({
  ...world.context,
  release: { ...world.context.release, features: [feature] },
});

const publishes = (shell: { calls: { command: string; args: string[] }[] }) =>
  shell.calls.filter(({ args }) => args[0] === "publish").map(({ args }) => args.join(" "));

describe("the features after a test release", () => {
  it("given beta publishes, when it is through, then each feature is handed the package on beta, from this commit", async () => {
    const world = branchWorld();
    const { feature, handed } = boardFeature();

    await branchRelease(withFeature(world, feature), { onDefault: "publish", channel: "beta" });

    expect(handed).toEqual([
      [
        expect.objectContaining({
          tag: "lib@1.3.0-beta.0",
          environment: "beta",
          commit: HEAD,
          unit: expect.objectContaining({ name: "lib", version: "1.3.0-beta.0" }),
        }),
      ],
    ]);
  });

  it("given a status missing on the board and a person at the terminal, when beta publishes, then what is missing shows, its fix is offered, and it publishes once fixed", async () => {
    const world = branchWorld({ yes: false, interactive: true });
    const { feature } = boardFeature();
    world.shell.seedOnce("board check", { status: 1, stdout: "  + create 🧪 Prerelease, blue\n" });
    world.prompter.answer(true);

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(world.output.text).toContain("+ create 🧪 Prerelease, blue");
    expect(world.shell.calls.map(({ command, args }) => [command, ...args].join(" "))).toContain(
      "board sync",
    );
    expect(done).toBe(true);
    expect(world.prompter.asked).toEqual(["Run board sync now?"]);
    expect(world.shell.calls.find(({ args }) => args[0] === "sync")?.env).toEqual(SETTINGS);
    expect(publishes(world.shell)).toEqual(["publish @acme/lib 1.3.0-beta.0"]);
  });

  it("given a status missing on the board and no one to ask, when beta is asked for, then nothing publishes and the reason shows", async () => {
    const world = branchWorld();
    const { feature, handed } = boardFeature();
    world.shell.seed("board check", { status: 1, stdout: "  + create 🧪 Prerelease, blue\n" });

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(done).toBe(false);
    expect(publishes(world.shell)).toEqual([]);
    expect(handed).toEqual([]);
    expect(world.output.text).toContain("+ create 🧪 Prerelease, blue");
  });

  it("given a status missing and a fix that needs no person, when beta publishes with nobody to ask, then the fix runs on its own and it publishes", async () => {
    const world = branchWorld();
    const { feature } = boardFeature({ fixAlone: true });
    world.shell.seedOnce("board check", { status: 1, stdout: "  + create 🧪 Prerelease, blue\n" });

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(world.shell.calls.map(({ command, args }) => [command, ...args].join(" "))).toContain(
      "board sync",
    );
    expect(done).toBe(true);
    expect(publishes(world.shell)).toEqual(["publish @acme/lib 1.3.0-beta.0"]);
  });

  it("given the board check's command is not installed, when beta is asked for, then it names the command, offers nothing and publishes nothing", async () => {
    const world = branchWorld({ yes: false, interactive: true });
    const { feature } = boardFeature();
    world.shell.seed("board check", { status: 127 });

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(done).toBe(false);
    expect(world.output.text).toContain(
      "Command not found: board (board statuses match the config)",
    );
    expect(world.output.text).not.toContain("Not signed in");
    expect(publishes(world.shell)).toEqual([]);
  });

  it("given an optional board not ready and the person says no, when beta is asked for, then it says so with its fix and still publishes", async () => {
    const world = branchWorld({ yes: false, interactive: true });
    const { feature, handed } = boardFeature({ optional: true });
    world.shell.seed("board check", { status: 1, stdout: "  + create 🧪 Prerelease, blue\n" });
    world.prompter.answer(false);

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(done).toBe(true);
    expect(world.output.text).toContain(
      "board statuses match the config: not yet  the release goes on; to fix it: shiplane doctor",
    );
    expect(publishes(world.shell)).toEqual(["publish @acme/lib 1.3.0-beta.0"]);
    expect(handed).toHaveLength(1);
  });

  it("given an optional board whose command is not installed, when beta is asked for, then it says so and still publishes", async () => {
    const world = branchWorld();
    const { feature } = boardFeature({ optional: true });
    world.shell.seed("board check", { status: 127 });

    const done = await branchRelease(withFeature(world, feature), {
      onDefault: "publish",
      channel: "beta",
    });

    expect(done).toBe(true);
    expect(world.output.text).not.toContain("Command not found");
    expect(publishes(world.shell)).toEqual(["publish @acme/lib 1.3.0-beta.0"]);
  });
});
