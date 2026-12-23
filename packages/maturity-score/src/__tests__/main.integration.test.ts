import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

import { contextFor, loadGame, offerScheduleIn, playIn, pullRequestIn } from "../main";
import { fakeVersionControl } from "../testing/public";

const config = `export default {
  subjects: async () => [{ id: "tidy", names: ["tidy"], version: "0.1.0" }],
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Hatchling", icon: "🐣", quests: { Docs: { check: async () => ({ met: true, evidence: "ok" }) } } },
  ],
};
`;

describe("running the game from a repository's config", () => {
  it("loads maturity.config and keeps the save file in the .maturity-score folder", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-main-"));
    await writeFile(path.join(repo, "maturity-score.config.mjs"), config);

    const board = await playIn(repo, { now: new Date("2026-12-08T12:00:00Z") });

    expect(board.rows[0]?.standing.level).toBe(1);
    expect(
      JSON.parse(await readFile(path.join(repo, ".maturity-score/save.json"), "utf8")),
    ).toMatchObject({
      subjects: { tidy: { level: 1 } },
    });
  });

  it("given only the date is new, then it writes nothing and keeps the date of the last change", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-same-"));
    const folder = path.join(repo, ".maturity-score");
    await writeFile(path.join(repo, "maturity-score.config.mjs"), config);
    const written = async () =>
      Promise.all(
        (await readdir(folder)).map(async (file) => [
          file,
          (await stat(path.join(folder, file))).mtimeMs,
          await readFile(path.join(folder, file), "utf8"),
        ]),
      );
    await playIn(repo, { now: new Date("2026-12-08T12:00:00Z") });
    const before = await written();

    const board = await playIn(repo, { now: new Date("2026-12-15T12:00:00Z") });

    expect(await written()).toEqual(before);
    expect(board.playedAt).toBe("2026-12-08T12:00:00.000Z");
  });

  it("given no config, then it says where it looked", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-none-"));

    await expect(playIn(repo)).rejects.toThrow(
      `No maturity-score.config.ts in ${repo}. Run maturity-score setup`,
    );
  });

  it("given a config with no version control, then reading it says how to set one", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-no-vcs-"));
    await writeFile(path.join(repo, "maturity-score.config.mjs"), config);
    const { versionControl } = contextFor(repo, await loadGame(repo));

    await expect(versionControl.tags("tidy@")).rejects.toThrow(
      "set `versionControl` in maturity-score.config.ts, such as git() from @maturity-score/git",
    );
  });

  it("given a config with version control, then the context reads the repository through it", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-vcs-"));
    await writeFile(path.join(repo, "maturity-score.config.mjs"), config);
    const game = {
      ...(await loadGame(repo)),
      versionControl: () => fakeVersionControl({ remoteUrl: "https://example.com/repo.git" }),
    };

    expect(await contextFor(repo, game).versionControl.remoteUrl()).toBe(
      "https://example.com/repo.git",
    );
  });

  it("given a config with no pull requests, then maturity-score pr says how to set one", async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-no-prs-"));
    await writeFile(path.join(repo, "maturity-score.config.mjs"), config);

    await expect(pullRequestIn(repo)).rejects.toThrow(
      "set `pullRequests` in maturity-score.config.ts, such as githubPullRequests() from @maturity-score/github",
    );
  });
});

describe("maturity-score pr on a repository already up to date", () => {
  const exec = promisify(execFile);
  /** A git repository whose quest answers what `answer.txt` holds, and whose pull requests are only told. */
  const repository = async () => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-pr-"));
    const git = (...args: string[]) =>
      exec("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });
    await writeFile(path.join(repo, "answer.txt"), "7 releases");
    await writeFile(path.join(repo, "met.txt"), "no");
    await writeFile(
      path.join(repo, "maturity-score.config.mjs"),
      `import { readFileSync } from "node:fs";
import { leaderboard } from ${JSON.stringify(path.resolve(import.meta.dirname, "../adapters/outputs/leaderboard.output.ts"))};
export default {
  subjects: async () => [{ id: "tidy", names: ["tidy"] }],
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Hatchling", icon: "🐣", quests: { Calm: { check: async () => ({
      met: readFileSync(${JSON.stringify(path.join(repo, "met.txt"))}, "utf8") === "yes",
      evidence: readFileSync(${JSON.stringify(path.join(repo, "answer.txt"))}, "utf8"),
    }) } } },
  ],
  outputs: [leaderboard()],
  versionControl: ({ run }) => ({
    commitMessage: () => "play a round",
    changes: () => run("git", ["status", "--porcelain"]),
    currentBranch: async () => "main",
    pushBranch: async () => {},
  }),
  pullRequests: () => ({ open: async () => "https://example.com/pull/1" }),
};
`,
    );
    const commit = async () => {
      await git("add", "-A");
      await git("commit", "--no-verify", "-m", "a round");
    };
    await git("init", "-b", "main");
    await commit();
    await pullRequestIn(repo, { now: new Date("2026-12-06T06:23:00Z") });
    await commit();
    return { repo, commit };
  };

  it("given every answer is the same a week later, then it opens nothing", async () => {
    const { repo } = await repository();

    expect(await pullRequestIn(repo, { now: new Date("2026-12-13T06:23:00Z") })).toBeUndefined();
  });

  it("given only the numbers of an answer moved, then it opens nothing and leaves a clean tree", async () => {
    const { repo, commit } = await repository();
    await writeFile(path.join(repo, "answer.txt"), "8 releases");
    await commit();

    expect(await pullRequestIn(repo, { now: new Date("2026-12-13T06:23:00Z") })).toBeUndefined();
    const { stdout } = await exec("git", ["status", "--porcelain"], { cwd: repo });
    expect(stdout).toBe("");
  });

  it("given the numbers moved, when played without a pull request, then they are written", async () => {
    const { repo } = await repository();
    await writeFile(path.join(repo, "answer.txt"), "8 releases");

    await playIn(repo, { now: new Date("2026-12-13T06:23:00Z") });

    const board = await readFile(path.join(repo, ".maturity-score/README.md"), "utf8");
    expect(board).toContain("8 releases");
    expect(board).toContain("Played on 2026-12-13");
  });

  it("given a level reached last round, then its 🎉 going away is no change", async () => {
    const { repo, commit } = await repository();
    await writeFile(path.join(repo, "met.txt"), "yes");
    await commit();
    await pullRequestIn(repo, { now: new Date("2026-12-13T06:23:00Z") });
    await commit();
    expect(await readFile(path.join(repo, ".maturity-score/README.md"), "utf8")).toContain("🎉");

    expect(await pullRequestIn(repo, { now: new Date("2026-12-20T06:23:00Z") })).toBeUndefined();
  });

  it("given a quest now met, then it opens a pull request dated of the new round", async () => {
    const { repo, commit } = await repository();
    await writeFile(path.join(repo, "met.txt"), "yes");
    await commit();

    expect(await pullRequestIn(repo, { now: new Date("2026-12-13T06:23:00Z") })).toBe(
      "https://example.com/pull/1",
    );
    expect(await readFile(path.join(repo, ".maturity-score/README.md"), "utf8")).toContain(
      "Played on 2026-12-13",
    );
  });
});

describe("offering a schedule from a repository's config", () => {
  const withPullRequests = (schedule: string) =>
    config.replace(
      "export default {",
      `export default {
  versionControl: () => ({ remoteUrl: async () => "https://example.com/repo.git" }),
  pullRequests: () => ({ open: async () => "", ${schedule} }),`,
    );
  const offer = async (content: string) => {
    const repo = await mkdtemp(path.join(tmpdir(), "maturity-offer-"));
    await writeFile(path.join(repo, "maturity-score.config.mjs"), content);
    let asked = 0;
    const said = await offerScheduleIn(repo, () => {
      asked += 1;
      return Promise.resolve("");
    });
    return { asked, said };
  };

  it("given pull requests that can run on a schedule, then it asks, and sets it for the remote", async () => {
    expect(
      await offer(
        withPullRequests("schedule: async (url) => ({ set: async (every) => `${every} ${url}` })"),
      ),
    ).toEqual({ asked: 1, said: "weekly https://example.com/repo.git" });
  });

  it.each([
    ["no pull requests", config],
    ["pull requests with no schedule", withPullRequests("")],
    ["a repository that cannot", withPullRequests("schedule: async () => undefined")],
  ])("given %s, then it asks nothing", async (_, content) => {
    expect(await offer(content)).toEqual({ asked: 0, said: undefined });
  });
});
