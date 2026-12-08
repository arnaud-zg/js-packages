import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import type { Game } from "../application/define-game";
import type { Quest } from "../ports/quest.port";
import type { SubjectSource } from "../ports/subject-source.port";
import { badgeSvg } from "../adapters/outputs/badge-svg.output";
import { leaderboard } from "../adapters/outputs/leaderboard.output";
import { listed } from "../adapters/quests/listed.quest";
import { version } from "../adapters/quests/version.quest";
import { saveFile } from "../adapters/save/save-file.store";
import { workspacePackages } from "../adapters/subjects/workspace-packages.source";
import { defineGame } from "../application/define-game";
import { commitMessage, play } from "../application/play";
import { fakeContext } from "../testing/public";

let repo: string;
const folder = () => path.join(repo, "maturity");
const write = async (file: string, content: string) => {
  await mkdir(folder(), { recursive: true });
  await writeFile(path.join(folder(), file), content);
};
const read = (file: string) => readFile(path.join(folder(), file), "utf8");
const pkg = async (dir: string, name: string, version: string) => {
  await mkdir(path.join(repo, dir), { recursive: true });
  await writeFile(path.join(repo, dir, "package.json"), JSON.stringify({ name, version }));
};
const round = (game: Game, now = "2026-12-08T12:00:00Z") =>
  play(game, {
    context: fakeContext({ cwd: repo, now: new Date(now) }),
    save: saveFile(folder()),
    write,
  });

const game = (quests: Record<string, Quest> = {}, subjects: SubjectSource = workspacePackages()) =>
  defineGame({
    subjects,
    levels: [
      { name: "Egg", icon: "🥚" },
      {
        name: "Hatchling",
        icon: "🐣",
        hint: "release 1.0.0",
        quests: { "Well explained": listed(["tidy"]), ...quests },
      },
      { name: "Ready to fly", icon: "🦅", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
    ],
    outputs: [badgeSvg(), leaderboard()],
  });

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "maturity-"));
  await writeFile(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  await pkg("packages/tidy", "tidy", "1.2.0");
  await pkg("packages/messy", "messy", "0.3.0");
});

describe("playing the maturity game on a workspace", () => {
  it("ranks every package, highest level first, with its next quest", async () => {
    const board = await round(game());

    expect(board.rows.map((row) => [row.id, row.standing.level, row.standing.next?.quest])).toEqual(
      [
        ["tidy", 2, undefined],
        ["messy", 0, "Well explained"],
      ],
    );
  });

  it("writes a badge per package that reads its level and progress", async () => {
    await round(game());

    expect(await read("messy.svg")).toContain(
      "<title>🥚 Egg: ▱ 0/1 · next: Well explained</title>",
    );
    expect(await read("tidy.svg")).toContain("<title>🦅 Ready to fly: top level</title>");
  });

  it("writes a leaderboard with each quest's evidence under a fold", async () => {
    await round(game());

    const board = await read("README.md");
    expect(board).toContain("🥚 Egg → 🐣 Hatchling (release 1.0.0) → 🦅 Ready to fly");
    expect(board).toContain(
      "| messy | 🥚 Egg | ▱ 0/1 | Well explained: your call: list it in maturity.config.ts |",
    );
    expect(board).toContain("- ⬜ 🦅 **Grown up**: release 1.0.0 (on 0.3.0)");
  });

  it("given a custom quest and a custom subject source, then they play like the built-in ones", async () => {
    const services: SubjectSource = () =>
      Promise.resolve([{ id: "billing-api", names: ["billing-api"] }]);
    const onCall: Quest = {
      check: (subject) =>
        Promise.resolve({ met: subject.id === "billing-api", evidence: "on call set" }),
    };

    const board = await round(game({ "On call": onCall }, services));

    expect(board.rows[0]?.results["On call"]).toMatchObject({ met: true, evidence: "on call set" });
  });

  it("given a quest that fails, then the package keeps last round's answer and the board flags it", async () => {
    let online = true;
    const flaky: Quest = {
      check: () =>
        online
          ? Promise.resolve({ met: true, evidence: "4 releases" })
          : Promise.reject(new Error("rate limited")),
    };
    await round(game({ Flaky: flaky }), "2026-11-01T12:00:00Z");

    online = false;
    const board = await round(game({ Flaky: flaky }));

    expect(board.rows.find((row) => row.id === "messy")?.results.Flaky).toMatchObject({
      met: true,
      stale: true,
      evidence: "4 releases (kept from 2026-11-01: rate limited)",
    });
    expect(await read("README.md")).toContain(
      "**Flaky**: 4 releases (kept from 2026-11-01: rate limited) ⚠️",
    );
  });

  it("given a package that reaches a new level, then the leaderboard cheers and the commit message names it", async () => {
    await round(game());
    await pkg("packages/messy", "messy", "1.0.0");

    const board = await round(
      defineGame({
        ...game(),
        levels: [
          ...game().levels.slice(0, 1),
          { name: "Hatchling", icon: "🐣", quests: { "Grown up": version() } },
        ],
      }),
    );

    expect(commitMessage(board)).toBe("chore: maturity (messy reached Hatchling 🐣)");
    expect(await read("README.md")).toContain("| messy | 🐣 Hatchling 🎉 |");
  });
});

describe("a game that is set up wrong", () => {
  it("refuses a quest name used in two levels, before any quest runs", () => {
    expect(() =>
      defineGame({
        subjects: workspacePackages(),
        levels: [
          { name: "Egg", icon: "🥚" },
          { name: "A", icon: "1", quests: { Same: listed() } },
          { name: "B", icon: "2", quests: { Same: listed() } },
        ],
      }),
    ).toThrow('Quest "Same" is in two levels');
  });

  it("refuses wrong quest options with what to fix", () => {
    expect(() => version({ atLeast: "one" })).toThrow("Invalid quest options");
  });
});
