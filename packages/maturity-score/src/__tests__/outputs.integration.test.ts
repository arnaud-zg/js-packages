import { describe, expect, it } from "vitest";

import type { LevelRule, QuestResult } from "../domain/game";
import type { Board } from "../ports/output.port";
import { badgeSvg } from "../adapters/outputs/badge-svg.output";
import { leaderboard } from "../adapters/outputs/leaderboard.output";
import { standing } from "../domain/game";

const levels: LevelRule[] = [
  { name: "Egg", icon: "🥚", quests: [] },
  { name: "Hatchling", icon: "🐣", hint: "release 1.0.0", quests: ["Calm API", "Docs"] },
];
const at = "2026-12-08T12:00:00.000Z";
const result = (met: boolean, evidence: string, stale?: true): QuestResult => ({
  met,
  evidence,
  checkedAt: at,
  ...(stale ? { stale } : {}),
});
const row = (id: string, results: Record<string, QuestResult>, previousLevel?: number) => ({
  id,
  subject: { id, names: [id] },
  standing: standing(levels, results, previousLevel),
  results,
});
const board: Board = {
  playedAt: at,
  levels,
  rows: [
    row("tidy", { "Calm API": result(true, "3 releases"), Docs: result(true, "listed") }, 0),
    row("messy", {
      "Calm API": result(false, "1 more release", true),
      Docs: result(true, "listed"),
    }),
  ],
};
const shown = async (output: ReturnType<typeof badgeSvg>) => {
  const files = new Map<string, string>();
  await output(board, {
    cwd: "/repo",
    write: (file, content) => Promise.resolve(void files.set(file, content)),
  });
  return files;
};

describe("showing the board", () => {
  it("draws one badge per subject: its level and XP, with the next quest on hover", async () => {
    const files = await shown(badgeSvg());

    expect(files.get("messy.svg")).toContain(">Egg ▰▱</text>");
    expect(files.get("messy.svg")).toContain("<title>🥚 Egg: ▰▱ 1/2 · next: Calm API</title>");
    expect(files.get("tidy.svg")).toContain("<title>🐣 Hatchling: top level</title>");
  });

  it("sizes each badge to its text: the full level name and every XP step", async () => {
    const badgeWidth = async (name: string, steps: number) => {
      const quests = Array.from({ length: steps }, (_, i) => `Quest ${i}`);
      const rules: LevelRule[] = [
        { name, icon: "🥚", quests: [] },
        { name: "Top", icon: "🐣", quests },
      ];
      const files = new Map<string, string>();
      await badgeSvg()(
        {
          playedAt: at,
          levels: rules,
          rows: [
            {
              id: "x",
              subject: { id: "x", names: ["x"] },
              standing: standing(rules, {}),
              results: {},
            },
          ],
        },
        { cwd: "/repo", write: (file, content) => Promise.resolve(void files.set(file, content)) },
      );
      const svg = files.get("x.svg") ?? "";
      return { svg, width: Number(/width="(\d+)"/.exec(svg)?.[1]) };
    };

    const long = await badgeWidth("An extraordinarily long starting level", 2);
    const short = await badgeWidth("Egg", 2);
    const manySteps = await badgeWidth("Egg", 6);

    expect(long.svg).toContain(">An extraordinarily long starting level ▱▱</text>");
    expect(long.width).toBeGreaterThan(short.width);
    expect(manySteps.svg).toContain(">Egg ▱▱▱▱▱▱</text>");
    expect(manySteps.width).toBeGreaterThan(short.width);
  });

  it("writes a leaderboard with the levels, each row, and every quest's evidence", async () => {
    const page = (await shown(leaderboard())).get("README.md");

    expect(page).toContain("🥚 Egg → 🐣 Hatchling (release 1.0.0)");
    expect(page).toContain("| messy | 🥚 Egg | ▰▱ 1/2 | Calm API: 1 more release |");
    expect(page).toContain("- ⬜ 🐣 **Calm API**: 1 more release ⚠️");
  });

  it("cheers a subject that levelled up since the last round", async () => {
    const page = (await shown(leaderboard())).get("README.md");

    expect(page).toContain("| tidy | 🐣 Hatchling 🎉 | top | – |");
  });
});
