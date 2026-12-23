import { describe, expect, it } from "vitest";

import type { Board } from "../ports/output.port";
import type { PullRequest } from "../ports/pull-request.port";
import type { RoundBranch } from "../ports/version-control.port";
import { openRoundPullRequest } from "../application/pull-request";
import { standing } from "../domain/game";
import { fakeVersionControl } from "../testing/public";

const levels = [
  { name: "Egg", icon: "🥚", quests: [] },
  { name: "Hatchling", icon: "🐣", quests: ["Docs"] },
];
const board: Board = {
  playedAt: "2026-12-18T14:05:09.000Z",
  levels,
  rows: [
    {
      id: "tidy",
      subject: { id: "tidy", names: ["tidy"] },
      standing: standing(levels, {}),
      results: {},
    },
  ],
};

/** A repository whose tree holds `before` until the round plays, then `after`. */
const world = (before: string, after: string) => {
  let played = false;
  const pushed: RoundBranch[] = [];
  const opened: PullRequest[] = [];
  return {
    pushed,
    opened,
    round: {
      folder: ".maturity-score",
      now: new Date(board.playedAt),
      play: () => {
        played = true;
        return Promise.resolve(board);
      },
      versionControl: fakeVersionControl({
        commitMessage: () => "chore(maturity): refresh the maturity badges",
        changes: () => (played ? after : before),
        currentBranch: "main",
        pushBranch: (change) => void pushed.push(change),
      }),
      pullRequests: {
        open: (request: PullRequest) => {
          opened.push(request);
          return Promise.resolve("https://github.com/me/repo/pull/7");
        },
      },
    },
  };
};

describe("opening a pull request for a round", () => {
  it("given the board changed, then it pushes the folder alone on its own branch and opens a pull request against the branch it was on", async () => {
    const { round, pushed, opened } = world("", " M .maturity-score/save.json");

    expect(await openRoundPullRequest(round)).toBe("https://github.com/me/repo/pull/7");
    expect(pushed).toEqual([
      {
        branch: "chore/maturity-score-2026-12-18-140509",
        message: "chore(maturity): refresh the maturity badges",
        paths: [".maturity-score"],
      },
    ]);
    expect(opened[0]).toMatchObject({
      base: "main",
      head: "chore/maturity-score-2026-12-18-140509",
      title: "chore(maturity): refresh the maturity badges",
    });
    expect(opened[0]?.body).toContain("| tidy | 🥚 Egg |");
  });

  it("given a round's pull request still open, then it updates that one and opens no other", async () => {
    const { round, pushed, opened } = world("", " M .maturity-score/save.json");
    const updated: unknown[] = [];
    const left = "chore/maturity-score-2026-12-11-140509";
    const heads = ["chore/maturity-score-docs", left];

    const url = await openRoundPullRequest({
      ...round,
      pullRequests: {
        ...round.pullRequests,
        findOpen: ({ base, isRound }) => {
          const head = base === "main" ? heads.find(isRound) : undefined;
          return Promise.resolve(
            head === undefined
              ? undefined
              : {
                  head,
                  update: (request) => {
                    updated.push(request);
                    return Promise.resolve("https://github.com/me/repo/pull/5");
                  },
                },
          );
        },
      },
    });

    expect(url).toBe("https://github.com/me/repo/pull/5");
    expect(pushed).toMatchObject([{ branch: left, replace: true }]);
    expect(updated).toMatchObject([{ title: "chore(maturity): refresh the maturity badges" }]);
    expect(opened).toEqual([]);
  });

  it("given the board did not change, then it opens nothing", async () => {
    const { round, pushed, opened } = world("", "");

    expect(await openRoundPullRequest(round)).toBeUndefined();
    expect([pushed, opened]).toEqual([[], []]);
  });

  it("given work not committed yet, then it plays nothing and says how to put it aside", async () => {
    const { round, pushed } = world(" M README.md", " M README.md");

    await expect(openRoundPullRequest(round)).rejects.toThrow("git stash --include-untracked");
    expect(pushed).toEqual([]);
  });

  it("given pull requests that are not ready, then it plays nothing and passes on their hint", async () => {
    const { round, pushed } = world("", " M .maturity-score/save.json");
    let played = false;

    await expect(
      openRoundPullRequest({
        ...round,
        play: () => {
          played = true;
          return round.play();
        },
        pullRequests: {
          ...round.pullRequests,
          ready: () => Promise.reject(new Error("gh is not signed in: run `gh auth login`")),
        },
      }),
    ).rejects.toThrow("gh auth login");
    expect([played, pushed]).toEqual([false, []]);
  });

  it("given a version control that only reads, then it says what it lacks", async () => {
    const { round } = world("", "");

    await expect(
      openRoundPullRequest({ ...round, versionControl: fakeVersionControl() }),
    ).rejects.toThrow("needs changes, currentBranch and pushBranch");
  });
});
