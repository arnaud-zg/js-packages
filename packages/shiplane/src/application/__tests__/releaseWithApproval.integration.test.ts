import { describe, expect, it } from "vitest";

import type { PlannedChangeset } from "../../domain/changes";
import type { Approval } from "../../domain/releasePr";
import { TEST_FLOW } from "../../testing/flow";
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
  autoRelease = false,
  interactive = true,
  yes = false,
}: { approval?: Approval; autoRelease?: boolean; interactive?: boolean; yes?: boolean } = {}) => {
  const world = testContext({
    units: [testUnit("api", { version: "0.0.1" })],
    approval,
    ...(autoRelease ? { appFlow: { ...TEST_FLOW, autoRelease: TEST_FLOW.path } } : {}),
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

describe("Feature: a release PR merged without a review", () => {
  const merges = (world: ReturnType<typeof setUp>) =>
    world.host.received.filter(({ type }) => type === "merge");

  it("given autoRelease and no terminal, when shiplane waits on #12, then it merges it as the host preselects and goes on", async () => {
    const world = setUp({ autoRelease: true, interactive: false, yes: true });
    world.host.seed({
      openPrs: [OPEN_12],
      merges: { allowed: ["--squash", "--rebase"], preselected: "--rebase" },
    });

    await releaseToEntry(world.context);

    expect(merges(world)).toEqual([{ type: "merge", pr: PR_12, method: "--rebase" }]);
    expect(world.output.text).toContain(
      "Merges by itself, without a review, once Fake Host allows it.",
    );
    expect(world.output.text).toContain("Release PR #12 merged");
  });

  it("given required checks still running, when the host refuses twice, then the reason is said once and it merges on the third try", async () => {
    const world = setUp({ autoRelease: true, interactive: false, yes: true });
    world.host.seed({ openPrs: [OPEN_12] }).refuseMerge("checks are running", "checks are running");

    await releaseToEntry(world.context);

    expect(world.output.text.split("Not yet: checks are running")).toHaveLength(2);
    expect(merges(world)).toHaveLength(1);
    expect(world.output.text).toContain("Release PR #12 merged");
  });

  it("given a merge queue that keeps #12 open once taken, when shiplane waits, then it asks for the merge only once", async () => {
    const world = setUp({ autoRelease: true, interactive: false, yes: true });
    world.host.seed({ openPrs: [OPEN_12] });
    let asked = 0;
    world.host.mergeUnattended = () => {
      asked += 1;
      world.host.seed({ prStates: { 12: ["OPEN", "OPEN", "MERGED"] } });
      return Promise.resolve(null);
    };

    await releaseToEntry(world.context);

    expect(asked).toBe(1);
    expect(world.output.text).toContain("Release PR #12 merged");
  });

  it("given a terminal, when shiplane merges by itself, then no merge key is offered", async () => {
    const world = setUp({ autoRelease: true });
    world.host.seed({ openPrs: [OPEN_12] });

    await releaseToEntry(world.context);

    expect(world.output.lines).toContain(
      "    d see the diff   o open it on Fake Host   Ctrl-C leave, continue later",
    );
  });

  it("given no autoRelease, when shiplane waits on #12, then it never merges it by itself", async () => {
    const world = setUp({ interactive: false, yes: true });
    world.host.seed({ openPrs: [OPEN_12], prStates: { 12: ["OPEN", "OPEN", "MERGED"] } });

    await releaseToEntry(world.context);

    expect(merges(world)).toEqual([]);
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

describe("Feature: a release PR goes out of date", () => {
  const PR_13 = { number: 13, url: "https://host.test/acme/repo/pull/13", head: "pr13" };
  const OPEN_13 = { branch: "shiplane/release-2026-10-11-0900-api", pr: PR_13 };
  const HOW = "#13";

  /** #12 and #13 open from one run; #12 merges, then the host can no longer merge #13. */
  const conflicted = (
    world: ReturnType<typeof setUp>,
    { onBranch = [{ subject: "chore(api): release v0.1.0", files: [] }] } = {},
  ) => {
    world.host.seed({
      openPrs: [OPEN_12, OPEN_13],
      prStates: { 12: ["MERGED"], 1800: ["MERGED"] },
      // Clean when the run starts, conflicting once #12 merged.
      conflictChecks: { 13: [false, true] },
    });
    world.source.seed({
      mergeBases: { "pr13...head": "base13" },
      diffs: {
        "base13..pr13": ["apps/api/CHANGELOG.md", "apps/api/package.json"],
        "base13..head": ["apps/api/CHANGELOG.md", "apps/web/src/home.tsx"],
      },
      commits: { "head..pr13": onBranch },
    });
    return world;
  };
  const closed = (world: ReturnType<typeof setUp>) =>
    world.host.received.filter(({ type }) => type === "close");

  describe("Scenario: shiplane says why and asks", () => {
    it("given #13 conflicting once #12 merged, when shiplane stops on it, then it names #12 and the files both changed, and offers to version it again first", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("leave");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain(
        "! #13 is out of date: #12 merged first and changed the same files.",
      );
      expect(world.output.text).toContain("both changed  apps/api/CHANGELOG.md");
      expect(world.output.text).toContain(
        "#13 only holds what shiplane wrote, so it can be written again from main.",
      );
      expect(world.prompter.initials[HOW]).toBe("again");
      expect(world.prompter.choices[HOW]).toEqual([
        {
          value: "again",
          label: "Version it again from main",
          hint: "opens a new PR, closes #13 (its branch is kept)",
        },
        { value: "leave", label: "Leave it", hint: "you fix #13 by hand" },
      ]);
    });

    it("given the person picks to version it again, when shiplane runs it, then a new PR versioned from main opens, #13 closes pointing to it, and the run carries on with it", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("again", "minor");

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(opened(world)).toHaveLength(1);
      const [close] = closed(world);
      expect(close).toMatchObject({ pr: PR_13 });
      const comment = close && "comment" in close ? close.comment : "";
      expect(comment).toContain("Replaced by #1800");
      expect(comment).toContain("Its branch is kept");
      expect(world.source.received).toContainEqual({ type: "pull" });
      expect(world.output.text).toContain("Release PR #1800 merged");
    });

    it("given the person leaves it, when shiplane stops, then nothing opens or closes and it says #13 has to be fixed by hand, how, and what the next run does", async () => {
      // given
      const world = conflicted(setUp());
      world.prompter.answer("leave");

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(opened(world)).toHaveLength(0);
      expect(closed(world)).toHaveLength(0);
      expect(world.output.lines).toEqual(
        expect.arrayContaining([
          "  ○ Left #13. It has to be fixed by hand:",
          "      fake-host checkout 13 && git merge origin/main",
          "      fix the conflicts, commit, git push",
          "    Then run shiplane: it sees #13 fixed and offers to merge it.",
        ]),
      );
    });

    it("given --yes, when #13 conflicts, then nothing is asked and it is versioned again from main, saying so", async () => {
      // given
      const world = conflicted(setUp({ interactive: false, yes: true }));

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.prompter.asked).not.toContain(HOW);
      expect(world.output.text).toContain(
        "--yes: versioning #13 again from main as a new PR; nothing existing is overwritten.",
      );
      expect(closed(world)).toHaveLength(1);
    });

    it("given no terminal and no --yes, when #13 conflicts, then it is left, with how to fix it", async () => {
      // given
      const world = conflicted(setUp({ interactive: false }));

      // when
      const ok = await releaseToEntry(world.context);

      // then
      expect(ok).toBe(true);
      expect(world.output.text).toContain("Not a terminal: nothing changed.");
      expect(world.output.text).toContain("○ Left #13. It has to be fixed by hand:");
      expect(closed(world)).toHaveLength(0);
    });
  });

  describe("Scenario: nothing is written unless it is safe", () => {
    it("given a commit on #13 shiplane did not make, when the person picks to version it again, then nothing opens or closes and that commit is named", async () => {
      // given
      const world = conflicted(setUp(), {
        onBranch: [
          { subject: "chore(api): release v0.1.0", files: [] },
          { subject: "docs: reword the api notes", files: [] },
        ],
      });
      world.prompter.answer("again");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain(
        "✗ #13 has a commit shiplane didn't make: docs: reword the api notes",
      );
      expect(world.output.text).toContain("Nothing changed.");
      expect(opened(world)).toHaveLength(0);
      expect(closed(world)).toHaveLength(0);
    });

    it("given main already released all #13 held, when the person picks to version it again, then nothing opens and it says to close #13", async () => {
      // given
      const world = conflicted(setUp());
      world.versioning.seed({ pending: [], plan: planFrom([], { "@acme/api": "0.0.1" }) });
      world.prompter.answer("again");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain(
        "○ #13 has nothing left to release: main already has it. Close #13.",
      );
      expect(opened(world)).toHaveLength(0);
      expect(closed(world)).toHaveLength(0);
    });
  });

  describe("Scenario: a later run says where #13 stands", () => {
    it("given #13 fixed by hand, when shiplane runs again, then it says #13 merges cleanly and waits for its merge", async () => {
      // given
      const world = setUp({ interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_13], prStates: { 13: ["MERGED"] } });

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain("↻ #13 merges cleanly: ready to merge.");
      expect(world.output.text).toContain("Release PR #13 merged");
    });

    it("given #13 still conflicting, when shiplane runs again, then it stops on it with the same question", async () => {
      // given
      const world = setUp();
      world.host.seed({ openPrs: [OPEN_13], conflicting: [13] });
      world.prompter.answer("leave");

      // when
      await releaseToEntry(world.context);

      // then
      expect(world.output.text).toContain(
        "! #13 is out of date: it can no longer merge with main.",
      );
      expect(world.prompter.asked).toContain(HOW);
    });

    it("given only other release PRs merged since #13 opened, when shiplane runs again, then #13 is not out of date", async () => {
      // given
      const world = setUp({ interactive: false, yes: true });
      world.host.seed({ openPrs: [OPEN_13], prStates: { 13: ["MERGED"] } });
      world.source.seed({
        commits: {
          "pr13..head": [{ subject: "chore(stay-fast): release v0.2.0 (#2509)", files: [] }],
        },
      });

      // when
      await releaseToEntry(world.context);

      // then
      expect(opened(world)).toHaveLength(0);
      expect(world.output.text).toContain("Release PR #13 merged");
    });
  });
});
