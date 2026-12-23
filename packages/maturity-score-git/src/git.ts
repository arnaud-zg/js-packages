import type { Repository, Tag, VersionControl } from "maturity-score/plugin";

import { conventionalCommit } from "./conventional-commit";

export interface GitOptions {
  /** The remote the repository pushes to. Default `origin`. */
  remote?: string;
  /** Writes the round's commit message. Default `conventionalCommit()`. */
  commitMessage?: VersionControl["commitMessage"];
}

/** `2026-11-20T10:00:00+01:00 shiplane@0.5.2` lines, as `git tag --format` prints them. */
const parseTags = (out: string): Tag[] =>
  out
    .split("\n")
    .map((line) => line.trim().split(" "))
    .flatMap(([date, name]) => (date && name ? [{ name, date: new Date(date) }] : []))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

/** The repository's tags, remote and commit message, read with the `git` command; and how a round is pushed. */
export const git =
  ({ remote = "origin", commitMessage = conventionalCommit() }: GitOptions = {}): ((
    repository: Repository,
  ) => Required<VersionControl>) =>
  ({ run }) => {
    const currentBranch = async () => (await run("git", ["branch", "--show-current"])).trim();
    return {
      tags: async (prefix) =>
        parseTags(
          await run("git", [
            "tag",
            "--list",
            `${prefix}*`,
            "--format=%(creatordate:iso-strict) %(refname:short)",
          ]),
        ),
      remoteUrl: () =>
        run("git", ["remote", "get-url", remote]).then(
          (url) => url.trim(),
          () => undefined,
        ),
      commitMessage,
      changes: async () => (await run("git", ["status", "--porcelain"])).trimEnd(),
      currentBranch,
      pushBranch: async ({ branch, message, paths, replace = false }) => {
        const base = await currentBranch();
        await run("git", ["switch", replace ? "-C" : "-c", branch]);
        try {
          await run("git", ["add", "--", ...paths]);
          await run("git", ["commit", "-m", message, "--", ...paths]);
          await run("git", ["push", ...(replace ? ["--force"] : []), "-u", remote, branch]);
        } finally {
          // Back where it started: the round's files now live on the branch alone.
          await run("git", ["switch", base]);
        }
      },
    };
  };
