import type { Shell, ShellResult } from "shiplane/plugin";
import { describe, expect, it } from "vitest";

import { githubHost } from "../github-code-host.adapter";

const ok = (stdout = ""): ShellResult => ({ status: 0, stdout, stderr: "" });

const replying = (...results: ShellResult[]) => {
  const calls: string[][] = [];
  const shell: Shell = {
    capture: (_command, args) => {
      calls.push([...args]);
      return Promise.resolve(results.shift() ?? ok());
    },
    attach: () => Promise.resolve(0),
    env: () => undefined,
  };
  return { shell, calls };
};

const MARKER = "<!-- shiplane:branch-release -->";
const PR = { number: 42, url: "https://github.com/o/r/pull/42" };

describe("the pull request of a branch", () => {
  it("given a branch with an open pull request, when it is read, then it is that pull request", async () => {
    const { shell, calls } = replying(
      ok('[{"number":42,"url":"https://github.com/o/r/pull/42","headRefOid":"abc"}]'),
    );

    await expect(githubHost("/repo", shell).prForBranch("feat/x")).resolves.toEqual({
      number: 42,
      url: "https://github.com/o/r/pull/42",
      head: "abc",
    });
    expect(calls[0]).toEqual(expect.arrayContaining(["--head", "feat/x", "--state", "open"]));
  });

  it("given a branch with no open pull request, when it is read, then there is none", async () => {
    const { shell } = replying(ok("[]"));

    await expect(githubHost("/repo", shell).prForBranch("feat/x")).resolves.toBeNull();
  });
});

describe("how a branch's last pull request ended", () => {
  it.each([
    ["MERGED", "merged"],
    ["CLOSED", "closed"],
  ])("given one that is %s, when it is read, then it is %s, with its date", async (state, how) => {
    const at = "2026-10-09T09:00:00Z";
    const { shell } = replying(ok(JSON.stringify([{ state, closedAt: at }])));

    await expect(githubHost("/repo", shell).endedPr?.("feat/x")).resolves.toEqual({ how, at });
  });

  it("given one merged, when it is read, then it says into which branch, and by which commit", async () => {
    const at = "2026-10-09T09:00:00Z";
    const { shell } = replying(
      ok(
        JSON.stringify([
          { state: "MERGED", closedAt: at, baseRefName: "main", mergeCommit: { oid: "abc" } },
        ]),
      ),
    );

    await expect(githubHost("/repo", shell).endedPr?.("feat/x")).resolves.toEqual({
      how: "merged",
      at,
      into: "main",
      commit: "abc",
    });
  });

  it.each([["[]"], ['[{"state":"OPEN","closedAt":null}]']])(
    "given %s, when it is read, then none ended",
    async (answer) => {
      const { shell } = replying(ok(answer));

      await expect(githubHost("/repo", shell).endedPr?.("feat/x")).resolves.toBeNull();
    },
  );
});

describe("one comment per pull request, kept up to date", () => {
  it("given a comment holding the marker, when upserted, then that comment is edited", async () => {
    const { shell, calls } = replying(
      ok(`{"id":7,"body":"hello"}\n{"id":9,"body":${JSON.stringify(`${MARKER}\nold`)}}\n`),
      ok(),
    );

    await githubHost("/repo", shell).upsertComment({
      on: PR,
      marker: MARKER,
      body: `${MARKER}\nnew`,
    });

    expect(calls[1]).toEqual([
      "api",
      "-X",
      "PATCH",
      "repos/{owner}/{repo}/issues/comments/9",
      "-f",
      `body=${MARKER}\nnew`,
    ]);
  });

  it("given no comment holding the marker, when upserted, then a comment is posted", async () => {
    const { shell, calls } = replying(ok(`{"id":7,"body":"hello"}\n`), ok());

    await githubHost("/repo", shell).upsertComment({
      on: PR,
      marker: MARKER,
      body: `${MARKER}\nnew`,
    });

    expect(calls[1]).toEqual([
      "api",
      "-X",
      "POST",
      "repos/{owner}/{repo}/issues/42/comments",
      "-f",
      `body=${MARKER}\nnew`,
    ]);
  });

  it("given a comment holding the marker and a body written from it, when upserted, then it is given that comment and the edit is what it wrote", async () => {
    const { shell, calls } = replying(
      ok(`{"id":9,"body":${JSON.stringify(`${MARKER}\nold`)}}\n`),
      ok(),
    );
    const given: (string | null)[] = [];

    await githubHost("/repo", shell).upsertComment({
      on: PR,
      marker: MARKER,
      body: (previous) => {
        given.push(previous);
        return `${MARKER}\nnew, after ${previous?.split("\n")[1] ?? "none"}`;
      },
    });

    expect(given).toEqual([`${MARKER}\nold`]);
    expect(calls[1]?.at(-1)).toBe(`body=${MARKER}\nnew, after old`);
  });

  it("given no comment holding the marker and a body written from it, when upserted, then it is given none", async () => {
    const { shell } = replying(ok(`{"id":7,"body":"hello"}\n`), ok());
    const given: (string | null)[] = [];

    await githubHost("/repo", shell).upsertComment({
      on: PR,
      marker: MARKER,
      body: (previous) => {
        given.push(previous);
        return MARKER;
      },
    });

    expect(given).toEqual([null]);
  });
});
