import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { Quest } from "../ports/quest.port";
import { defineGame } from "../application/define-game";
import { defineQuest } from "../application/define-quest";

const quest: Quest = { check: () => Promise.resolve({ met: true, evidence: "ok" }) };
const subjects = () => Promise.resolve([]);

describe("a game that is set up wrong", () => {
  it("refuses a quest name used in two levels, before any quest runs", () => {
    expect(() =>
      defineGame({
        subjects,
        levels: [
          { name: "Egg", icon: "🥚" },
          { name: "A", icon: "1", quests: { Same: quest } },
          { name: "B", icon: "2", quests: { Same: quest } },
        ],
      }),
    ).toThrow('Quest "Same" is in two levels');
  });

  it("refuses a game with no level above the start", () => {
    expect(() => defineGame({ subjects, levels: [{ name: "Egg", icon: "🥚" }] })).toThrow(
      "at least one above it",
    );
  });

  it("refuses wrong quest options with what to fix", () => {
    const releases = defineQuest({
      options: z.object({ min: z.number() }),
      check: () => Promise.resolve({ met: true, evidence: "ok" }),
    });

    expect(() => releases({ min: "three" } as never)).toThrow("Invalid quest options");
  });
});
