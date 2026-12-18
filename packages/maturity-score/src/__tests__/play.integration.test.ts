import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import type { Game } from "../application/define-game";
import type { Quest } from "../ports/quest.port";
import type { SubjectSource } from "../ports/subject-source.port";
import { conventionalCommit } from "../adapters/messages/conventional-commit.message";
import { listed } from "../adapters/quests/listed.quest";
import { version } from "../adapters/quests/version.quest";
import { saveFile } from "../adapters/save/save-file.store";
import { workspacePackages } from "../adapters/subjects/workspace-packages.source";
import { defineGame } from "../application/define-game";
import { play } from "../application/play";
import { commitMessageOf } from "../main";
import { fakeContext } from "../testing/public";

let repo: string;
const pkg = async (dir: string, name: string, version: string) => {
  await mkdir(path.join(repo, dir), { recursive: true });
  await writeFile(path.join(repo, dir, "package.json"), JSON.stringify({ name, version }));
};
const round = (game: Game, now = "2026-12-08T12:00:00Z") =>
  play(game, {
    context: fakeContext({ cwd: repo, now: new Date(now) }),
    save: saveFile(path.join(repo, "maturity")),
    write: () => Promise.resolve(),
  });

const game = (quests: Record<string, Quest> = {}, subjects: SubjectSource = workspacePackages()) =>
  defineGame({
    subjects,
    levels: [
      { name: "Egg", icon: "🥚" },
      { name: "Hatchling", icon: "🐣", quests: { "Well explained": listed(["tidy"]), ...quests } },
      { name: "Ready to fly", icon: "🦅", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
    ],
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

  it("given a quest that fails, then the package keeps last round's answer, flagged stale", async () => {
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
  });

  it("given a package that reaches a new level, then the commit message names it", async () => {
    const grownUp = defineGame({
      subjects: workspacePackages(),
      levels: [
        { name: "Egg", icon: "🥚" },
        { name: "Hatchling", icon: "🐣", quests: { "Grown up": version() } },
      ],
    });
    await round(grownUp);
    await pkg("packages/messy", "messy", "1.0.0");

    expect(commitMessageOf(grownUp)(await round(grownUp))).toBe(
      "chore(maturity): messy reached Hatchling 🐣",
    );
  });

  it("given level-ups too long for one header, then the header counts them and the body lists them", async () => {
    const grownUp = defineGame({
      subjects: workspacePackages(),
      levels: [
        { name: "Egg", icon: "🥚" },
        { name: "A level with a rather long name", icon: "🐣", quests: { "Grown up": version() } },
      ],
    });
    await pkg("packages/tidy", "tidy", "0.1.0");
    await round(grownUp);
    await pkg("packages/messy", "messy", "1.0.0");
    await pkg("packages/tidy", "tidy", "1.0.0");

    expect(conventionalCommit()(await round(grownUp))).toBe(
      [
        "chore(maturity): 2 subjects levelled up",
        "",
        "- messy reached A level with a rather long name 🐣",
        "- tidy reached A level with a rather long name 🐣",
      ].join("\n"),
    );
  });

  it("given nobody levelled up, then the commit message is plain", async () => {
    await round(game());

    expect(conventionalCommit()(await round(game()))).toBe("chore(maturity): play a round");
  });

  it("given a type, a scope and a header limit, then the message follows them", async () => {
    const grownUp = defineGame({
      subjects: workspacePackages(),
      levels: [
        { name: "Egg", icon: "🥚" },
        { name: "Hatchling", icon: "🐣", quests: { "Grown up": version() } },
      ],
    });
    await round(grownUp);
    await pkg("packages/messy", "messy", "1.0.0");
    const board = await round(grownUp);

    expect(conventionalCommit({ type: "build", scope: "" })(board)).toBe(
      "build: messy reached Hatchling 🐣",
    );
    expect(conventionalCommit({ scope: "score", headerMax: 30 })(board)).toBe(
      "chore(score): 1 subject levelled up\n\n- messy reached Hatchling 🐣",
    );
  });

  it("given a game with its own commit message, then that one writes it", async () => {
    const own = defineGame({ ...game(), commitMessage: (board) => `score: ${board.rows.length}` });

    expect(commitMessageOf(own)(await round(own))).toBe("score: 2");
  });
});
