import { describe, expect, it } from "vitest";

import type { LevelRule, QuestResult } from "../domain/game";
import { keepLast, standing } from "../domain/game";

const levels: LevelRule[] = [
  { name: "Egg", icon: "🥚", quests: [] },
  { name: "Hatchling", icon: "🐣", quests: ["Calm API", "Bug free", "Well explained"] },
  { name: "Ready to fly", icon: "🦅", quests: ["Grown up", "Popular"] },
];
const at = "2026-12-08T00:00:00.000Z";
const results = (
  met: string[],
  all = ["Calm API", "Bug free", "Well explained", "Grown up", "Popular"],
) =>
  Object.fromEntries(
    all.map((quest): [string, QuestResult] => [
      quest,
      { met: met.includes(quest), evidence: `${quest}?`, checkedAt: at },
    ]),
  );

describe("a subject's standing", () => {
  it("given 2 of 3 Hatchling quests met, then it stays an Egg with 2/3 XP and the third as next quest", () => {
    expect(standing(levels, results(["Calm API", "Bug free"]))).toEqual({
      level: 0,
      reached: levels[0],
      xp: 2,
      of: 3,
      next: { quest: "Well explained", evidence: "Well explained?" },
      levelledUp: false,
    });
  });

  it("given every quest of a level above met but one below missing, then it never skips a level", () => {
    expect(standing(levels, results(["Calm API", "Bug free", "Grown up", "Popular"])).level).toBe(
      0,
    );
  });

  it("given every quest met, then it stands on the top level with nothing left to do", () => {
    expect(
      standing(levels, results(["Calm API", "Bug free", "Well explained", "Grown up", "Popular"])),
    ).toEqual({
      level: 2,
      reached: levels[2],
      xp: 0,
      of: 0,
      levelledUp: false,
    });
  });

  it("given a higher level than last time, then it says it levelled up", () => {
    expect(
      standing(levels, results(["Calm API", "Bug free", "Well explained"]), 0).levelledUp,
    ).toBe(true);
  });
});

describe("a quest that could not be checked", () => {
  it("given an earlier answer, then it keeps that answer and says why", () => {
    const last = { met: true, evidence: "4 releases", checkedAt: "2026-11-01T00:00:00.000Z" };
    expect(keepLast(new Error("rate limited"), last, at)).toEqual({
      met: true,
      evidence: "4 releases (kept from 2026-11-01: rate limited)",
      checkedAt: "2026-11-01T00:00:00.000Z",
      stale: true,
    });
  });

  it("given it could not be checked last time either, then the answer stays word for word", () => {
    const last = { met: true, evidence: "4 releases", checkedAt: "2026-11-01T00:00:00.000Z" };
    const kept = keepLast(new Error("rate limited"), last, at);

    expect(keepLast(new Error("rate limited"), kept, at)).toEqual(kept);
  });

  it("given no earlier answer, then it is not met and says it could not check", () => {
    expect(keepLast(new Error("offline"), undefined, at)).toMatchObject({
      met: false,
      evidence: "could not check: offline",
    });
  });
});
