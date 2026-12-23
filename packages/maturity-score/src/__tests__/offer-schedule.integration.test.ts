import { describe, expect, it } from "vitest";

import type { Every, RoundSchedule } from "../ports/pull-request.port";
import { offerSchedule } from "../application/offer-schedule";

/** A person who gives `answers` in turn, and a schedule that holds what they chose. */
const offered = async (answers: string[], current?: RoundSchedule["current"]) => {
  const questions: string[] = [];
  const set: Every[] = [];
  const said = await offerSchedule({
    schedule: {
      ...(current === undefined ? {} : { current }),
      set: (every) => {
        set.push(every);
        return Promise.resolve(`Wrote it: ${every}`);
      },
    },
    ask: (question) => {
      questions.push(question);
      return Promise.resolve(answers.shift() ?? "no");
    },
  });
  return { questions, set, said };
};

describe("offering to refresh the badges on a schedule", () => {
  it("given Enter, then it is weekly", async () => {
    const { questions, set, said } = await offered([""]);

    expect(questions[0]).toContain("[weekly] / daily / monthly / no");
    expect(set).toEqual(["weekly"]);
    expect(said).toBe("Wrote it: weekly");
  });

  it.each(["daily", "weekly", "monthly"] as const)("given %s, then it is %s", async (every) => {
    expect((await offered([` ${every.toUpperCase()} `])).set).toEqual([every]);
  });

  it("given no, then nothing is written", async () => {
    expect(await offered(["no"])).toMatchObject({ set: [], said: undefined });
  });

  it("given an answer it does not know, then it asks again", async () => {
    const { questions, set } = await offered(["hourly", "daily"]);

    expect(questions).toHaveLength(2);
    expect(set).toEqual(["daily"]);
  });

  it("given a frequency chosen before, then Enter keeps it", async () => {
    const { questions, set } = await offered([""], "monthly");

    expect(questions[0]).toContain("[monthly] / daily / weekly / no");
    expect(set).toEqual(["monthly"]);
  });

  it("given a schedule written by hand, then Enter leaves it alone", async () => {
    const { questions, set } = await offered([""], "custom");

    expect(questions[0]).toContain("[no] / daily / weekly / monthly");
    expect(set).toEqual([]);
  });

  describe("then whether to merge without a review", () => {
    const choose = async (answers: string[], merges?: boolean) => {
      const questions: string[] = [];
      const set: unknown[][] = [];
      await offerSchedule({
        schedule: {
          ...(merges === undefined ? {} : { merges }),
          set: (...choice) => {
            set.push(choice);
            return Promise.resolve("");
          },
        },
        ask: (question) => {
          questions.push(question);
          return Promise.resolve(answers.shift() ?? "");
        },
      });
      return { questions, set };
    };

    it("given Enter twice, then a person merges", async () => {
      const { questions, set } = await choose(["", ""], false);

      expect(questions[1]).toContain("Merge each pull request without a review?  [no] / yes");
      expect(set).toEqual([["weekly", false]]);
    });

    it("given yes, then it merges by itself, and Enter keeps that next time", async () => {
      expect((await choose(["", "yes"], false)).set).toEqual([["weekly", true]]);
      expect((await choose(["", ""], true)).set).toEqual([["weekly", true]]);
    });

    it("given no schedule wanted, or no such choice, then it is not asked", async () => {
      expect((await choose(["no"], false)).questions).toHaveLength(1);
      expect(await choose([""])).toMatchObject({ set: [["weekly"]] });
    });
  });
});
