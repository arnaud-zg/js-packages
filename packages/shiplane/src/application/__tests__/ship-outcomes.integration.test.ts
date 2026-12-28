import { describe, expect, it } from "vitest";

import type { Decision } from "../../ports/delivery.port";
import { shipTo } from "../ship";
import { decidingModule, jobOn, SHIP_YML, shipWorld } from "./shipWorld";

// Whether a ship says it worked: a script reads the exit code, so nothing shipped must not look fine.

/** A package the registry lacks: one publish, built first. */
const toPublish = decidingModule(
  () => ({
    action: "ship",
    kind: "publish",
    jobs: [{ ...jobOn("publish pkg"), needsBuild: true }],
  }),
  { kind: "published-package" },
);

/** The first PR the fake code host opens. */
const PR = 1800;

/** A unit that needs a small PR merged before it ships, then needs nothing. */
const movingFirst = () => {
  const moved = { done: false };
  return decidingModule((): Decision =>
    moved.done
      ? { action: "none", status: "moved" }
      : {
          action: "pull-request",
          question: "Move a first?",
          branch: "shiplane/move-a",
          title: "chore(a): move",
          body: "a moves first.",
          changesets: [],
          write: () => {
            moved.done = true;
            return Promise.resolve([]);
          },
        },
  );
};

describe("Feature: where a package publishes from decides whether the ship worked", () => {
  it("given --via ci and no ship.yml on main, when a package ships, then it fails and nothing publishes", async () => {
    // given
    const { context, shell, ci, output } = shipWorld([], { deciding: toPublish, decided: ["pkg"] });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.text).toContain("nothing published: fix it, or publish from this machine.");
    expect(shell.calls).toEqual([]);
    expect(ci.received).toEqual([]);
  });

  it("given the person cancels where to publish from, when two packages ship, then they are asked once, nothing shipped and the run is fine", async () => {
    // given
    const { context, shell, ci, source, prompter, output } = shipWorld([], {
      deciding: toPublish,
      decided: ["pkg", "kit"],
    });
    source.seed({ files: { [`pkg@0.1.0:${SHIP_YML}`]: "store/preview" } });
    prompter.answer(null);

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual(["Where should pkg@0.1.0, kit@0.1.0 publish from?"]);
    expect(output.lines).toContain("  Nothing shipped.");
    expect(shell.calls).toEqual([]);
    expect(ci.received).toEqual([]);
  });
});

describe("Feature: a ship where nothing can go", () => {
  it("given the only app skipped by the forced way, when shipping, then the run fails and nothing else is said or run", async () => {
    // given
    const { context, source, output, shell, ci } = shipWorld(["api"], { yes: true });
    source.seed({ files: {} });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toEqual(["  ! api@0.1.0  no ship.yml: ship it from this machine"]);
    expect(shell.calls).toEqual([]);
    expect(ci.received).toEqual([]);
  });

  it("given no terminal and the only app stuck both ways, when shipping, then the run fails and nothing else is said or run", async () => {
    // given
    const { context, source, output, shell, ci } = shipWorld(["api"], {
      yes: true,
      interactive: false,
    });
    source.seed({ files: {}, diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.lines).toEqual([
      "  ✗ api@0.1.0  no ship.yml, and main moved past it: nothing can ship it",
      "    pnpm shiplane doctor  adds it, for the next version",
    ]);
    expect(shell.calls).toEqual([]);
    expect(ci.received).toEqual([]);
  });
});

describe("Feature: a pull request that has to merge before a unit ships", () => {
  it("given the PR is closed without a merge, when shipping, then the ship fails and nothing ships", async () => {
    // given
    const { context, host, output, shell } = shipWorld([], {
      yes: true,
      deciding: movingFirst(),
      decided: ["a"],
    });
    host.seed({ prStates: { [PR]: ["CLOSED"] } });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.text).toContain(`#${PR} was closed without a merge`);
    expect(output.text).not.toContain("a@0.1.0  moved");
    expect(shell.calls).toEqual([]);
  });

  it("given the person says not now, when shipping, then the unit is left for later, asked once, and the run is fine", async () => {
    // given
    const { context, prompter, output, source } = shipWorld([], {
      deciding: movingFirst(),
      decided: ["a"],
    });
    prompter.answer(false);

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual(["Move a first?"]);
    expect(output.lines).toContain("  · a@0.1.0  left for later");
    expect(source.received).toEqual([]);
  });
});
