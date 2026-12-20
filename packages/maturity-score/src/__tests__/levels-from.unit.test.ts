import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineGame } from "../application/define-game";
import { defineQuest } from "../application/define-quest";
import { levelsFrom } from "../main";
import { fakeContext, sampleSubject } from "../testing/public";

const waited = defineQuest({
  options: z.object({ days: z.number().default(1) }),
  check: (_subject, { days }) => Promise.resolve({ met: true, evidence: `${String(days)} days` }),
});
const plugin = { waited, notAQuest: () => "a helper the plugin also exports" };

const egg = { name: "Egg", icon: "🥚" };
const levelsWith = (slot: unknown) =>
  levelsFrom([egg, { name: "Bird", icon: "🐣", hint: "fly", quests: { Waited: slot } }], plugin);
const evidenceOf = async (slot: unknown) =>
  (await levelsWith(slot)[1]?.quests.Waited?.check(sampleSubject(), fakeContext()))?.evidence;

describe("levels written as data", () => {
  it("make a game, with their names, icons and hints", () => {
    const { levels } = defineGame({
      subjects: () => Promise.resolve([]),
      levels: levelsWith("waited"),
    });

    expect(levels[0]).toEqual(egg);
    expect(levels[1]).toMatchObject({ name: "Bird", icon: "🐣", hint: "fly" });
  });

  it("take a quest by its name alone, with its defaults", async () => {
    expect(await evidenceOf("waited")).toBe("1 days");
  });

  it("take a quest with its options", async () => {
    expect(await evidenceOf({ use: "waited", with: { days: 7 } })).toBe("7 days");
  });

  it("can name maturity-score's own quests without being handed them", async () => {
    expect(await evidenceOf({ use: "version", with: { atLeast: "99.0.0" } })).toContain(
      "release 99.0.0",
    );
  });

  it.each(["wated", "notAQuest", "toString"])("refuse %s, and list what exists", (name) => {
    expect(() => levelsWith(name)).toThrow(`No quest named "${name}": use one of version, listed`);
  });

  it("refuse a wrong option, before any quest runs", () => {
    expect(() => levelsWith({ use: "waited", with: { days: "7" } })).toThrow(
      "Invalid quest options",
    );
  });

  it("refuse a misspelled field, and say where it is", () => {
    expect(() => levelsFrom([egg, { name: "Bird", icon: "🐣", quest: {} }], {})).toThrow(
      /Invalid levels:[\s\S]*\[1\]/,
    );
  });
});
