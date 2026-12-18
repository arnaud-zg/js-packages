import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { nodeContext } from "maturity-score/decide";
import { beforeEach, describe, expect, it } from "vitest";

import { git } from "../git";

const exec = promisify(execFile);
let repo: string;
const sh = (args: string[], env: Record<string, string> = {}) =>
  exec("git", args, { cwd: repo, env: { ...process.env, ...env } });
const read = (options?: Parameters<typeof git>[0]) =>
  nodeContext(repo, undefined, git(options)).versionControl;

/** A release tag made at `date`. */
const tagAt = (name: string, date: string) =>
  sh(["tag", "-a", name, "-m", name], { GIT_COMMITTER_DATE: date });

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "maturity-git-"));
  await sh(["init", "-q"]);
  await sh(["config", "user.name", "Test"]);
  await sh(["config", "user.email", "test@example.com"]);
  await sh(["commit", "-q", "--allow-empty", "-m", "first"]);
});

describe("reading a git repository", () => {
  it("given tags of several packages, then it lists those with the prefix, oldest first", async () => {
    await tagAt("tidy@0.2.0", "2026-11-01T10:00:00Z");
    await tagAt("tidy@0.1.0", "2026-10-01T10:00:00Z");
    await tagAt("messy@1.0.0", "2026-10-15T10:00:00Z");

    expect(await read().tags("tidy@")).toEqual([
      { name: "tidy@0.1.0", date: new Date("2026-10-01T10:00:00Z") },
      { name: "tidy@0.2.0", date: new Date("2026-11-01T10:00:00Z") },
    ]);
  });

  it("reads the URL of the remote it is told, origin by default", async () => {
    await sh(["remote", "add", "origin", "git@github.com:me/packages.git"]);
    await sh(["remote", "add", "upstream", "https://github.com/them/packages.git"]);

    expect(await read().remoteUrl()).toBe("git@github.com:me/packages.git");
    expect(await read({ remote: "upstream" }).remoteUrl()).toBe(
      "https://github.com/them/packages.git",
    );
  });

  it("given no remote, then there is no URL", async () => {
    expect(await read().remoteUrl()).toBeUndefined();
  });

  it("writes the round's commit message, conventionalCommit() unless told another", () => {
    const board = { playedAt: "2026-12-08T12:00:00Z", levels: [], rows: [] };

    expect(read().commitMessage(board)).toBe("chore(maturity): play a round");
    expect(read({ commitMessage: () => "score" }).commitMessage(board)).toBe("score");
  });
});
