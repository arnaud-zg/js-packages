import { defineQuest, z } from "maturity-score/plugin";

import type { ReleaseSubject } from "../domain/stepQuests";

const DAY_MS = 24 * 60 * 60 * 1000;
const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;
const left = (count: number) => `${count} more ${count === 1 ? "day" : "days"}`;

/**
 * Met once a step before has run exactly this code for `days`: `testedFor({ days: 2, on: "rc" })`.
 * Without `on`, the step that has run it the longest counts. New code starts the count again.
 */
export const testedFor = defineQuest({
  options: z.object({
    days: z.number().positive().default(1).describe("How long it ran there"),
    on: z.string().optional().describe("The step that ran it; any step before, when unset"),
  }),
  check: ({ ran }: ReleaseSubject, { days: wanted, on }, { now }) => {
    const times = ran
      .filter(({ step }) => on === undefined || step === on)
      .flatMap(({ step, at }) => (at === null ? [] : [{ step, since: Date.parse(at) }]))
      .sort((left, right) => left.since - right.since);
    const [longest] = times;
    if (!longest) {
      return Promise.resolve({ met: false, evidence: `${on ?? "no step"} has not run this code` });
    }
    const out = (now.getTime() - longest.since) / DAY_MS;
    return Promise.resolve(
      out >= wanted
        ? { met: true, evidence: `${days(Math.floor(out))} on ${longest.step}` }
        : {
            met: false,
            evidence: `${left(Math.ceil(wanted - out))} on ${longest.step}`,
          },
    );
  },
});
