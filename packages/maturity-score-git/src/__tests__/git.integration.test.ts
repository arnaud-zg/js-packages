import { execFile } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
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
/** The adapter itself, with every method `maturity-score pr` needs. */
const pushing = () =>
  git()({
    cwd: repo,
    run: async (command, args) => (await exec(command, [...args], { cwd: repo })).stdout,
  });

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

    expect(read().commitMessage(board)).toBe("chore(maturity): refresh the maturity badges");
    expect(read({ commitMessage: () => "score" }).commitMessage(board)).toBe("score");
  });

  it("tells uncommitted work apart from a clean tree, and names the branch checked out", async () => {
    await sh(["switch", "-q", "-c", "main"]);
    expect(await pushing().changes()).toBe("");
    expect(await pushing().currentBranch()).toBe("main");

    await writeFile(path.join(repo, "notes.md"), "draft");

    expect(await pushing().changes()).toContain("notes.md");
  });
});

describe("pushing a round on its own branch", () => {
  it("commits the paths alone, pushes the branch, and comes back to a clean tree", async () => {
    const remote = await mkdtemp(path.join(tmpdir(), "maturity-remote-"));
    await exec("git", ["init", "-q", "--bare", remote]);
    await sh(["switch", "-q", "-c", "main"]);
    await sh(["remote", "add", "origin", remote]);
    await mkdir(path.join(repo, ".maturity-score"));
    await writeFile(path.join(repo, ".maturity-score/save.json"), "{}");

    await pushing().pushBranch({
      branch: "chore/maturity-score-1",
      message: "chore(maturity): refresh the maturity badges",
      paths: [".maturity-score"],
    });

    const shown = await exec(
      "git",
      ["log", "-1", "--format=%s", "--name-only", "chore/maturity-score-1"],
      { cwd: remote },
    );
    expect(shown.stdout).toContain("chore(maturity): refresh the maturity badges");
    expect(shown.stdout).toContain(".maturity-score/save.json");
    expect(await pushing().currentBranch()).toBe("main");
    expect(await pushing().changes()).toBe("");
  });

  it("given a branch to replace, then the remote one holds the new round alone, on top of main", async () => {
    const remote = await mkdtemp(path.join(tmpdir(), "maturity-remote-"));
    await exec("git", ["init", "-q", "--bare", remote]);
    await sh(["switch", "-q", "-c", "main"]);
    await sh(["remote", "add", "origin", remote]);
    const save = path.join(repo, ".maturity-score/save.json");
    await mkdir(path.dirname(save));
    const push = async (content: string, message: string, replace: boolean) => {
      await writeFile(save, content);
      await pushing().pushBranch({
        branch: "chore/maturity-score-1",
        message,
        paths: [".maturity-score"],
        replace,
      });
    };
    await push("1", "last week", false);
    await sh(["commit", "-q", "--allow-empty", "-m", "main moved"]);
    await mkdir(path.dirname(save), { recursive: true });

    await push("2", "this week", true);

    const log = await exec("git", ["log", "--format=%s", "chore/maturity-score-1"], {
      cwd: remote,
    });
    expect(log.stdout.trim().split("\n")).toEqual(["this week", "main moved", "first"]);
  });
});
