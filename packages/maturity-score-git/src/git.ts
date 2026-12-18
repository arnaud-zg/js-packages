import type { Tag, VersionControl, VersionControlAdapter } from "maturity-score/plugin";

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

/** The repository's tags, remote and commit message, read with the `git` command. */
export const git =
  ({
    remote = "origin",
    commitMessage = conventionalCommit(),
  }: GitOptions = {}): VersionControlAdapter =>
  ({ run }) => ({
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
  });
