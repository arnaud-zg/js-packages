import { describe, expect, it } from "vitest";

import type { Quest } from "../ports/quest.port";
import { version } from "../adapters/quests/version.quest";
import { decide } from "../decide";
import { defineQuest, z } from "../plugin";
import { fakeContext, sampleSubject } from "../testing/public";

interface Launches {
  launches: number;
}
const launched = defineQuest({
  options: z.object({ atLeast: z.number().default(10) }),
  check: ({ launches }: Launches, { atLeast }) =>
    Promise.resolve({ met: launches >= atLeast, evidence: `${launches} of ${atLeast} launches` }),
});
const rollout = (launches: number) =>
  decide({
    levels: [
      { name: "10%" },
      { name: "50%", quests: { Tried: launched({ atLeast: 10 }) } },
      { name: "100%", quests: { Proven: launched({ atLeast: 100 }) } },
    ],
    about: { launches },
    context: fakeContext(),
  });

describe("deciding from quests", () => {
  it.each([
    [0, "10%", { quest: "Tried", evidence: "0 of 10 launches" }],
    [10, "50%", { quest: "Proven", evidence: "10 of 100 launches" }],
    [100, "100%", undefined],
  ])(
    "given %i launches, then it reaches %s and says what is next",
    async (launches, name, next) => {
      const decided = await rollout(launches);

      expect(decided.reached).toBe(name);
      expect(decided.next).toEqual(next);
    },
  );

  it("gives every answer, met or not", async () => {
    const { results } = await rollout(10);

    expect(Object.entries(results).map(([name, { met }]) => [name, met])).toEqual([
      ["Tried", true],
      ["Proven", false],
    ]);
  });

  it("given a quest that cannot be checked, then it is not met and says why", async () => {
    const offline: Quest = { check: () => Promise.reject(new Error("rate limited")) };

    const decided = await decide({
      levels: [{ name: "held" }, { name: "out", quests: { Calm: offline } }],
      about: sampleSubject(),
      context: fakeContext(),
    });

    expect(decided).toMatchObject({
      level: 0,
      next: { quest: "Calm", evidence: "could not check: rate limited" },
    });
  });

  it("takes the quests a config plays, as they are", async () => {
    const decided = await decide({
      levels: [{ name: "young" }, { name: "stable", quests: { "Grown up": version() } }],
      about: sampleSubject({ version: "1.2.0" }),
      context: fakeContext(),
    });

    expect(decided.reached).toBe("stable");
  });

  it("given a quest named in two levels, then it refuses to decide", async () => {
    await expect(
      decide({
        levels: [
          { name: "a" },
          { name: "b", quests: { Same: version() } },
          { name: "c", quests: { Same: version() } },
        ],
        about: sampleSubject(),
        context: fakeContext(),
      }),
    ).rejects.toThrow('Quest "Same" is in two levels');
  });
});
