import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { contextFor, loadGame, playIn, pullRequestIn } from "../main";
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
