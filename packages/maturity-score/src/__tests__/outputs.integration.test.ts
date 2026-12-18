import { describe, expect, it } from "vitest";

import type { LevelRule, QuestResult } from "../domain/game";
import type { Board } from "../ports/output.port";
import { badgePalettes, badgeSvg } from "../adapters/outputs/badge-svg.output";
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

    expect(files.get("messy.svg")).toContain(">Egg</text>");
    expect(files.get("messy.svg")?.match(/class="step"/g)).toHaveLength(2);
    expect(files.get("messy.svg")?.match(/class="step" [^>]*opacity/g)).toHaveLength(1);
    expect(files.get("messy.svg")).toContain("<title>🥚 Egg: ▰▱ 1/2 · next: Calm API</title>");
    expect(files.get("tidy.svg")).toContain("<title>🐣 Hatchling: top level</title>");
  });

  it("gives every badge one width, the widest level's, its name on the left and its bar in a column after the widest name", async () => {
    const files = await shown(badgeSvg());
    const widthOf = (svg = "") => Number(/width="(\d+)"/.exec(svg)?.[1]);
    const [messy, tidy] = [files.get("messy.svg"), files.get("tidy.svg")];

    expect(widthOf(messy)).toBe(widthOf(tidy));
    expect(widthOf(tidy)).toBeGreaterThanOrEqual(6 * "Hatchling".length + 27);
    const name = Number(/x="([\d.]+)"[^>]*>Egg<\/text>/.exec(messy ?? "")?.[1]);
    const step = Number(/class="step" x="([\d.]+)"/.exec(messy ?? "")?.[1]);
    expect(step - name).toBeGreaterThanOrEqual(6 * "Hatchling".length);
    expect(messy).not.toContain("textLength");
    const icon = Number(/<rect width="(\d+)"/.exec(messy ?? "")?.[1]);
    expect(messy).toContain(`<rect x="${icon + 2}"`);
  });

  it("fills every step of the top level's own quests, where the steps start on the other badges", async () => {
    const files = await shown(badgeSvg());
    const tidy = files.get("tidy.svg") ?? "";
    const first = (svg = "") => /class="step" x="([\d.]+)"/.exec(svg)?.[1];

    expect(tidy.match(/class="step"/g)).toHaveLength(2);
    expect(tidy).not.toContain("opacity");
    expect(tidy).not.toContain(">max<");
    expect(first(tidy)).toBe(first(files.get("messy.svg")));
  });

  it("paints the level box in the colours given, and sizes each badge alone when asked", async () => {
    const files = await shown(badgeSvg({ colors: { start: "#123456" }, width: "own" }));
    const widthOf = (svg = "") => Number(/width="(\d+)"/.exec(svg)?.[1]);

    expect(files.get("messy.svg")).toContain('fill="#123456"');
    expect(files.get("tidy.svg")).toContain('fill="#d4a017"');
    expect(widthOf(files.get("messy.svg"))).toBeLessThan(widthOf(files.get("tidy.svg")));
  });

  it("paints the level box from a palette picked by name, or one built on it", async () => {
    const named = await shown(badgeSvg({ colors: "accessible" }));
    const built = await shown(
      badgeSvg({ colors: { ...badgePalettes.accessible, top: "#000000" } }),
    );

    expect(named.get("messy.svg")).toContain(`fill="${badgePalettes.accessible.start}"`);
    expect(named.get("tidy.svg")).toContain(`fill="${badgePalettes.accessible.top}"`);
    expect(built.get("tidy.svg")).toContain('fill="#000000"');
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
