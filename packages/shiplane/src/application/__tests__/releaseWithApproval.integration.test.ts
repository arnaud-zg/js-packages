import { describe, expect, it } from "vitest";

import type { PlannedChangeset } from "../../domain/changes";
import type { Approval } from "../../domain/releasePr";
import { planFrom } from "../../testing/plans";
import { changesetText, testContext, testUnit } from "../../testing/releaseContext";
import { releaseToEntry } from "../releaseToEntry";

const RATE_LIMIT: PlannedChangeset = {
  id: "rate-limit",
  summary: "Rate limit per key.",
  releases: [{ name: "@acme/api", type: "minor" }],
};

const PR_12 = { number: 12, url: "https://host.test/acme/repo/pull/12", head: "pr12" };
const OPEN_12 = { branch: "shiplane/release-2026-10-11-0900", pr: PR_12 };

/** One app, api 0.0.1, with a changeset pending and a person who picks it. */
const setUp = ({
  approval,
  interactive = true,
  yes = false,
}: { approval?: Approval; interactive?: boolean; yes?: boolean } = {}) => {
  const world = testContext({
    units: [testUnit("api", { version: "0.0.1" })],
    approval,
    interactive,
    yes,
  });
  world.versioning.seed({
    pending: [
      { id: RATE_LIMIT.id, text: changesetText({ "@acme/api": "minor" }, RATE_LIMIT.summary) },
    ],
    plan: planFrom([RATE_LIMIT], { "@acme/api": "0.0.1" }),
  });
  world.source.seed({ tags: { "api@0.0.1": "t0" } });
  world.host.seed({ releasedTags: ["api@0.0.1"] });
  world.prompter.answer(["api"]);
  return world;
};

const opened = (world: ReturnType<typeof setUp>) =>
  world.host.received.filter(({ type }) => type === "pr");

describe("Feature: waiting for a release PR", () => {
  describe("Scenario: approval required, run from CI", () => {
    it("given #12 open and no terminal, when shiplane runs, then it leaves #12 for later with exit 0, never merging it", async () => {
      // given
      const world = setUp({ approval: "required", interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_12] });

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.output.text).toContain(PR_12.url);
      expect(world.output.text).toContain("Left #12 waiting. Run shiplane once it's approved.");
      expect(world.host.received.some(({ type }) => type === "merge")).toBe(false);
    });
  });

  describe("Scenario: approval required, in a terminal", () => {
    it("given #12 open, when shiplane waits, then it says leaving is safe and offers no merge key, even when m is pressed", async () => {
      // given
      const world = setUp({ approval: "required" });
      world.host.seed({ openPrs: [OPEN_12], prStates: { 12: ["OPEN", "OPEN", "MERGED"] } });
      world.prompter.press("m");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain("Waiting for approval on #12");
      expect(world.output.text).toContain("It's safe to leave: run shiplane later");
      expect(world.output.lines).toContain(
        "    d see the diff   o open it on Fake Host   Ctrl-C leave, continue later",
      );
      expect(world.host.received.some(({ type }) => type === "merge")).toBe(false);
    });
  });

  describe("Scenario: solo, no approval key", () => {
    it("given #12 open, when the person presses m, then it merges from the terminal as before, with the same hint line", async () => {
      // given
      const world = setUp();
      world.host.seed({ openPrs: [OPEN_12] });
      world.prompter.press("m").answer("--squash");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.lines).toContain(
        "    d see the diff   m merge it from here   o open it on Fake Host   Ctrl-C leave, continue later",
      );
      expect(world.host.received).toContainEqual({ type: "merge", pr: PR_12, method: "--squash" });
    });
  });
});

describe("Feature: coming back to a release", () => {
  describe("Scenario: still open, main unchanged", () => {
    it("given someone left #12 waiting, when shiplane runs again, then it picks up #12 and opens no second PR", async () => {
      // given
      const world = setUp({ approval: "required", interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_12] });

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.output.text).toContain("↻ Picking up release #12: still waiting for approval");
      expect(world.output.text).toContain("To cancel it, close it on Fake Host.");
      expect(opened(world)).toEqual([]);
    });
  });

  describe("Scenario: the reviewer merged it", () => {
    it("given #12 merged while nobody watched, when shiplane runs again, then it says what is left, tags and ships once", async () => {
      // given
      const world = setUp({ approval: "required" });
      world.source.seed({
        versionCommits: {
          "apps/api@0.1.0": { sha: "r2", subject: "chore(api): release v0.1.0 (#12)" },
        },
      });
      const merged = testUnit("api", { version: "0.1.0" });
      world.context.release = { ...world.context.release, units: [merged] };
      world.context.load = () => Promise.resolve(world.context.release);
      world.prompter.answer(true);

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain("↻ Picking up a merged release");
      expect(world.output.text).toContain("Left to do: tag 1 version → ship to preview");
      const tags = world.source.received.filter(({ type }) => type === "tag");
      expect(tags).toEqual([expect.objectContaining({ name: "api@0.1.0", sha: "r2" })]);
      expect(opened(world)).toEqual([]);
    });
  });

  describe("Scenario: cancelled on the host", () => {
    it("given #12 closed while waiting, when the wait ends, then it says nothing shipped with exit 0, and the next run opens a fresh PR", async () => {
      // given
      const world = setUp({ approval: "required" });
      world.host.seed({ openPrs: [OPEN_12], prStates: { 12: ["OPEN", "CLOSED"] } });

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.output.text).toContain("○ Release #12 was closed: nothing shipped.");
      expect(world.output.text).toContain("Run shiplane to open a new release");

      // and when shiplane runs again
      world.host.seed({ openPrs: [], prStates: { 1800: ["OPEN", "MERGED"] } });
      world.prompter.answer(["api"], "minor");
      await releaseToEntry(world.context);

      // then
      expect(opened(world)).toHaveLength(1);
    });
  });
});

describe("Feature: main moved while the release PR waited", () => {
  const MOVED = {
    commits: {
      "pr12..head": [
        { subject: "feat(api): rate limit per key (#41)", files: [] },
        { subject: "fix(web): empty state on search (#43)", files: [] },
        { subject: "chore: bump eslint (#44)", files: [] },
      ],
    },
  };

  describe("Scenario: the stale PR is replaced", () => {
    it("given 3 commits on main after #12, when shiplane runs, then a new PR replaces #12 and #12 closes with the reason, the commits and a link", async () => {
      // given
      const world = setUp({ approval: "required", interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_12] });
      world.source.seed(MOVED);

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      const [replacement] = opened(world);
      expect(replacement).toMatchObject({
        body: expect.stringMatching(/^Replaces #12, which went out of date when main moved\./),
      });
      const types = world.host.received.map(({ type }) => type);
      expect(types.indexOf("pr")).toBeLessThan(types.indexOf("close"));
      const close = world.host.received.find(({ type }) => type === "close");
      expect(close).toMatchObject({ pr: PR_12 });
      const comment = close && "comment" in close ? close.comment : "";
      expect(comment).toContain("3 commits were merged into main after this release PR was opened");
      expect(comment).toContain("Replaced by #1800");
      expect(comment).toContain("- feat(api): rate limit per key (#41)");
      expect(world.output.text).toContain(
        "↻ Release #12 is out of date: 3 commits landed on main since.",
      );
    });
  });

  describe("Scenario: the replacement fails to open", () => {
    it("given 3 commits on main after #12 and the host refusing new PRs, when shiplane runs, then #12 stays open with no comment and the run fails", async () => {
      // given
      const world = setUp({ approval: "required", interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_12] });
      world.source.seed(MOVED);
      world.host.failCreate(new Error("the host is down"));

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(false);
      expect(world.host.received.some(({ type }) => type === "close")).toBe(false);
      expect(await world.host.openPrsFrom("shiplane/release-")).toContainEqual(PR_12);
    });
  });
});

describe("Feature: a release PR conflicts once another one merged", () => {
  const BRANCH_13 = "shiplane/release-2026-10-11-0900-api";
  const PR_13 = {
    number: 13,
    url: "https://host.test/acme/repo/pull/13",
    head: "pr13",
    branch: BRANCH_13,
  };
  const OPEN_13 = { branch: BRANCH_13, pr: PR_13 };
  const HOW = "How should #13 be fixed?";
  const FORCE = `Force-push ${BRANCH_13}, and only it?`;

  /** #12 and #13 open from one run; #12 merges, then the host can no longer merge #13. */
  const conflicted = (
    world: ReturnType<typeof setUp>,
    { pr = PR_13, then = ["MERGED"] }: { pr?: typeof PR_13; then?: ("OPEN" | "MERGED")[] } = {},
  ) => {
    world.host.seed({
      openPrs: [OPEN_12, { branch: BRANCH_13, pr }],
      prStates: { 12: ["MERGED"], 13: then, 1800: ["MERGED"] },
      conflicting: [13],
    });
    world.source.seed({
      mergeBases: { "pr13...head": "base13" },
      diffs: {
        "base13..pr13": ["apps/api/CHANGELOG.md", "apps/api/package.json"],
        "base13..head": ["apps/api/CHANGELOG.md", "apps/web/src/home.tsx"],
      },
      commits: { "head..pr13": [{ subject: "chore(release): api v0.1.0", files: [] }] },
      changed: ["apps/api/package.json", "apps/api/CHANGELOG.md"],
    });
    return world;
  };
  const types = (world: ReturnType<typeof setUp>) => world.source.received.map(({ type }) => type);

  describe("Scenario: the person is shown the conflict and picks the fix", () => {
    it("given #13 conflicting, when shiplane stops on it, then it says which PR merged first, the files both changed and that a release PR can be written again, and offers merge first", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("merge");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain(
        "! #13 can no longer merge: #12 merged first and changed the same files.",
      );
      expect(world.output.text).toContain("both changed  apps/api/CHANGELOG.md");
      expect(world.output.text).toContain(
        "shiplane wrote every file in #13 (versions, changelogs, changesets), so it can write them again from main.",
      );
      expect(world.prompter.initials[HOW]).toBe("merge");
      expect(world.prompter.choices[HOW]?.map(({ value }) => value)).toEqual([
        "merge",
        "replace",
        "leave",
      ]);
    });

    it("given the person picks merge, when shiplane fixes #13, then its branch takes main's files, is versioned again and pushed without force, and the same PR is updated and waited on", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("merge");

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      const events = types(world);
      expect(world.source.received[events.indexOf("merge-keeping")]).toMatchObject({
        branch: BRANCH_13,
        base: "main",
      });
      expect(events.indexOf("commit")).toBeGreaterThan(events.indexOf("merge-keeping"));
      expect(world.source.received).toContainEqual({ type: "push", branch: BRANCH_13 });
      expect(events).not.toContain("force-push-release");
      expect(world.versioning.applied.length).toBeGreaterThan(0);
      expect(world.host.received).toContainEqual(
        expect.objectContaining({ type: "edit", pr: PR_13 }),
      );
      expect(opened(world)).toHaveLength(0);
      expect(world.output.text).toContain("Release PR #13 merged");
    });

    it("given the person picks replace, when shiplane fixes #13, then a release versioned from main replaces it and #13 closes pointing to it", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("replace", "minor");

      // when
      await releaseToEntry(world.context);

      // then
      const close = world.host.received.find(({ type }) => type === "close");
      expect(close).toMatchObject({ pr: PR_13 });
      const comment = close && "comment" in close ? close.comment : "";
      expect(comment).toContain("#12 merged first and changed the same files");
      expect(comment).toContain("Replaced by #1800");
    });

    it("given the person picks leave, when shiplane stops, then nothing is pushed, nothing closes and it says how to pick up", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("leave");

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(
        types(world).filter((type) => type.startsWith("push") || type === "force-push-release"),
      ).toEqual([]);
      expect(world.host.received.some(({ type }) => type === "close" || type === "edit")).toBe(
        false,
      );
      expect(world.output.text).toContain(
        "Left #13 as it is. Fix it, or run shiplane again to pick a fix.",
      );
    });
  });

  describe("Scenario: a force push, only where the repository allows it and the person confirms", () => {
    it("given a repository that allows it, when shiplane stops on #13, then rebuild is offered after merge, saying it force-pushes that branch only", async () => {
      // given
      const world = conflicted(setUp());
      world.source.allowReleaseForcePush();
      world.prompter.answer("merge");

      // when
      await releaseToEntry(world.context);

      // then
      const choices = world.prompter.choices[HOW] ?? [];
      expect(choices.map(({ value }) => value)).toEqual(["merge", "rebuild", "replace", "leave"]);
      expect(choices.find(({ value }) => value === "rebuild")?.hint).toContain(
        `force-pushes ${BRANCH_13} only`,
      );
      expect(world.prompter.initials[HOW]).toBe("merge");
    });

    it("given the person picks rebuild, when shiplane asks, then it lays out the branch, the commits it drops, the new base and the guard, and asks with no as the default", async () => {
      // given
      const world = conflicted(setUp());
      world.source.allowReleaseForcePush();
      world.prompter.answer("rebuild", true);

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain("Force push, this branch only:");
      expect(world.output.text).toContain(`branch    ${BRANCH_13}  (#13)`);
      expect(world.output.text).toContain(
        "drops     1 commit main does not have: chore(release): api v0.1.0",
      );
      expect(world.output.text).toContain("new base  origin/main");
      expect(world.output.text).toContain("guard     refused if origin's branch moved off pr13");
      expect(world.prompter.initials[FORCE]).toBe(false);
    });

    it("given the person confirms the rebuild, when shiplane fixes #13, then its branch starts again from main and is force-pushed against its known head, and no other push runs", async () => {
      // given
      const world = conflicted(setUp());
      world.source.allowReleaseForcePush();
      world.prompter.answer("rebuild", true);

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      const events = types(world);
      expect(world.source.received[events.indexOf("rebuild")]).toMatchObject({
        branch: BRANCH_13,
        base: "main",
      });
      expect(world.source.received.filter(({ type }) => type === "force-push-release")).toEqual([
        { type: "force-push-release", branch: BRANCH_13, expected: "pr13" },
      ]);
      expect(events).not.toContain("push");
      expect(events).not.toContain("merge-keeping");
      expect(world.output.text).toContain("Release PR #13 merged");
    });

    it("given the person declines the force push, when shiplane asks again, then rebuild is no longer offered and the merge they pick pushes without force", async () => {
      // given
      const world = conflicted(setUp());
      world.source.allowReleaseForcePush();
      world.prompter.answer("rebuild", false, "merge");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain("Not force-pushed.");
      expect(world.prompter.choices[HOW]?.map(({ value }) => value)).toEqual([
        "merge",
        "replace",
        "leave",
      ]);
      expect(types(world)).not.toContain("force-push-release");
      expect(world.source.received).toContainEqual({ type: "push", branch: BRANCH_13 });
    });

    it("given --yes and a repository that allows force pushes, when #13 conflicts, then nothing is asked, it is merged with a plain push and the reason is said", async () => {
      // given
      const world = conflicted(setUp({ interactive: false, yes: true }));
      world.source.allowReleaseForcePush();

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.prompter.asked).not.toContain(HOW);
      expect(world.output.text).toContain(
        "--yes: merging main into #13, the fix that never force-pushes.",
      );
      expect(types(world)).not.toContain("force-push-release");
      expect(world.source.received).toContainEqual({ type: "push", branch: BRANCH_13 });
    });

    it("given a repository that allows it and a PR outside the release branches, when it conflicts, then rebuild is not offered", async () => {
      // given
      const stray = { ...PR_13, branch: "feat/not-a-release" };
      const world = conflicted(setUp(), { pr: stray });
      world.source.allowReleaseForcePush();
      world.prompter.answer("leave");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.prompter.choices[HOW]?.map(({ value }) => value)).not.toContain("rebuild");
    });
  });

  describe("Scenario: what needs no choice", () => {
    it("given #12 and #13 open from one run, when #12 merges and #13 still merges cleanly, then #13 is kept and waited on, with nothing asked", async () => {
      // given
      const world = setUp({ interactive: false, yes: true });
      world.host.seed({
        openPrs: [OPEN_12, OPEN_13],
        prStates: { 12: ["MERGED"], 13: ["MERGED"] },
      });

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.prompter.asked).not.toContain(HOW);
      expect(types(world)).not.toContain("merge-keeping");
      expect(world.output.text).toContain("Release PR #13 merged");
    });

    it("given #13 conflicting and a host that does not name its branch, when shiplane runs with --yes, then a release versioned from main replaces #13", async () => {
      // given
      const unnamed = { number: 13, url: PR_13.url, head: PR_13.head };
      const world = conflicted(setUp({ interactive: false, yes: true }), {
        pr: unnamed as typeof PR_13,
      });

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.host.received.find(({ type }) => type === "close")).toMatchObject({
        pr: unnamed,
      });
      expect(world.output.text).toContain(
        "--yes: replacing #13 with a release versioned from main, as its branch is not known.",
      );
    });
  });
});
