import { describe, expect, it } from "vitest";

import { githubPullRequests } from "../pull-requests";

type Run = (command: string, args: readonly string[]) => Promise<string>;

const round = {
  base: "main",
  head: "chore/maturity-score-1",
  title: "chore(maturity): refresh the maturity badges",
  body: "The board",
};

const recording = (answer: string) => {
  const calls: string[][] = [];
  const run: Run = (command, args) => {
    calls.push([command, ...args]);
    return Promise.resolve(answer);
  };
  return { calls, run };
};

describe("opening a pull request on GitHub", () => {
  it("opens it through the REST API, which works where GraphQL is blocked, and answers its URL", async () => {
    const { calls, run } = recording("https://github.com/me/repo/pull/7\n");

    const url = await githubPullRequests()({ cwd: "/repo", run }).open(round);

    expect(url).toBe("https://github.com/me/repo/pull/7");
    expect(calls).toEqual([
      [
        "gh",
        "api",
        "--method",
        "POST",
        "repos/{owner}/{repo}/pulls",
        "--raw-field",
        "base=main",
        "--raw-field",
        "head=chore/maturity-score-1",
        "--raw-field",
        "title=chore(maturity): refresh the maturity badges",
        "--raw-field",
        "body=The board",
        "--jq",
        ".html_url",
      ],
    ]);
  });

  it("given a repo, then it opens it there, whatever the remote is", async () => {
    const { calls, run } = recording("https://github.com/me/other/pull/1\n");

    await githubPullRequests({ repo: "me/other" })({ cwd: "/repo", run }).open(round);

    expect(calls[0]).toContain("repos/me/other/pulls");
  });
});

describe("finding a round's pull request still open", () => {
  const isRound = (head: string) => head.startsWith("chore/maturity-score-");

  it("takes the round's among those open, and updates its title and body", async () => {
    const { calls, run } = recording("9 feat/other\n5 chore/maturity-score-1\n");
    const found = await githubPullRequests()({ cwd: "/repo", run }).findOpen?.({
      base: "main",
      isRound,
    });

    expect(found?.head).toBe("chore/maturity-score-1");
    await found?.update({ title: "a round", body: "The board" });
    expect(calls[1]).toEqual([
      "gh",
      "api",
      "--method",
      "PATCH",
      "repos/{owner}/{repo}/pulls/5",
      "--raw-field",
      "title=a round",
      "--raw-field",
      "body=The board",
      "--jq",
      ".html_url",
    ]);
  });

  it("asks only for pull requests of the repository itself, never a fork's with the same branch name", async () => {
    const { calls, run } = recording("");
    const found = await githubPullRequests()({ cwd: "/repo", run }).findOpen?.({
      base: "main",
      isRound,
    });

    expect(found).toBeUndefined();
    expect(calls[0]?.join(" ")).toContain("base=main");
    expect(calls[0]?.at(-1)).toContain(".head.repo.full_name == .base.repo.full_name");
  });
});

describe("checking gh before a round", () => {
  const readyWith = (run: Run, repo?: string) =>
    githubPullRequests({ repo })({ cwd: "/repo", run }).ready?.();

  it("given gh can read the repository, then it is ready, without asking who is signed in", async () => {
    const { calls, run } = recording("me/repo\n");

    await readyWith(run);

    expect(calls).toEqual([["gh", "api", "repos/{owner}/{repo}", "--jq", ".full_name"]]);
  });

  it("given a repo, then it checks that one", async () => {
    const { calls, run } = recording("me/other\n");

    await readyWith(run, "me/other");

    expect(calls[0]).toContain("repos/me/other");
  });

  it("given gh missing, signed out or with no access, then it says how to get it ready", async () => {
    await expect(readyWith(() => Promise.reject(new Error("exit 1")))).rejects.toThrow(
      "install it from https://cli.github.com, then run `gh auth login`",
    );
  });
});
