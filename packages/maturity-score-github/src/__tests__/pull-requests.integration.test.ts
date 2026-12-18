import { describe, expect, it } from "vitest";

import { githubPullRequests } from "../pull-requests";

describe("opening a pull request on GitHub", () => {
  it("opens it with the gh command and answers its URL", async () => {
    const calls: [string, readonly string[]][] = [];
    const run = (command: string, args: readonly string[]) => {
      calls.push([command, args]);
      return Promise.resolve("https://github.com/me/repo/pull/7\n");
    };

    const url = await githubPullRequests()({ cwd: "/repo", run }).open({
      base: "main",
      head: "chore/maturity-score-1",
      title: "chore(maturity): play a round",
      body: "The board",
    });

    expect(url).toBe("https://github.com/me/repo/pull/7");
    expect(calls).toEqual([
      [
        "gh",
        [
          "pr",
          "create",
          "--base",
          "main",
          "--head",
          "chore/maturity-score-1",
          "--title",
          "chore(maturity): play a round",
          "--body",
          "The board",
        ],
      ],
    ]);
  });
});

describe("checking gh before a round", () => {
  const readyWith = (run: (command: string, args: readonly string[]) => Promise<string>) =>
    githubPullRequests()({ cwd: "/repo", run }).ready?.();

  it("given gh signed in, then it is ready", async () => {
    const calls: string[] = [];

    await readyWith((command, args) => {
      calls.push([command, ...args].join(" "));
      return Promise.resolve("Logged in to github.com\n");
    });

    expect(calls).toEqual(["gh auth status"]);
  });

  it("given gh missing or signed out, then it says how to get it ready", async () => {
    await expect(readyWith(() => Promise.reject(new Error("exit 1")))).rejects.toThrow(
      "install it from https://cli.github.com, then run `gh auth login`",
    );
  });
});
