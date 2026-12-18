import type { QuestContext } from "maturity-score/decide";
import type { DecideContext } from "shiplane/plugin";
import { decide, noVersionControl } from "maturity-score/decide";
import { defineQuest } from "maturity-score/plugin";
import { z } from "shiplane/plugin";

import { count, timeOut } from "./wording";

/** What an update must show before it reaches `to` percent of people. */
export const RolloutStepSchema = z.object({
  to: z.number().int().min(1).max(100).describe("The share of people it reaches next, in percent"),
  minLaunches: z.number().int().min(0).default(1).describe("Launches since it went out"),
  maxCrashPercent: z.number().min(0).max(100).default(0).describe("Launches that may crash"),
  minHours: z.number().min(0).default(24).describe("Hours since it went out"),
});
export type RolloutStep = z.output<typeof RolloutStepSchema>;

/** The steps an update widens through when the app names none. */
export const DEFAULT_ROLLOUT: RolloutStep[] = [10, 25, 50, 100].map((to) =>
  RolloutStepSchema.parse({ to }),
);

export const RolloutSchema = z
  .array(RolloutStepSchema)
  .min(1)
  .refine((steps) => steps.every(({ to }, index) => to > (steps[index - 1]?.to ?? 0)), {
    message: "each step reaches more people than the one before",
  })
  .refine((steps) => steps.at(-1)?.to === 100, {
    message: "the last step reaches everyone: to: 100",
  })
  .default(DEFAULT_ROLLOUT);

/** What EAS measured of an update since it went out. */
export interface Measured {
  launches: number;
  crashes: number;
  hoursOut: number;
}

const answer = (met: boolean, evidence: string) => Promise.resolve({ met, evidence });

const calm = defineQuest({
  options: z.object({ maxCrashPercent: z.number() }),
  check: ({ launches, crashes }: Measured, { maxCrashPercent }) => {
    const percent = crashes === 0 ? 0 : (crashes / (launches + crashes)) * 100;
    const crashed = count({ total: crashes, one: "crash", many: "crashes" });
    const share = `${Number(percent.toFixed(2))}% of launches, ${maxCrashPercent}% allowed`;
    return answer(
      percent <= maxCrashPercent,
      `${crashed} since it went out${maxCrashPercent > 0 ? ` (${share})` : ""}`,
    );
  },
});

const launched = defineQuest({
  options: z.object({ minLaunches: z.number() }),
  check: ({ launches }: Measured, { minLaunches }) =>
    answer(
      launches >= minLaunches,
      launches === 0 ? "nobody has launched it yet" : `${launches} of ${minLaunches} launches`,
    ),
});

const outLongEnough = defineQuest({
  options: z.object({ minHours: z.number() }),
  check: ({ hoursOut }: Measured, { minHours }) =>
    answer(hoursOut >= minHours, `out for ${timeOut(hoursOut)} of ${timeOut(minHours)}`),
});

/** What to do about the first thing a step still misses. */
const ADVICE: Record<string, string> = {
  Calm: "look before widening, or roll back",
  Launched: "wait for launches",
  "Out long enough": "give it time",
};

const worldOf = ({ root, now }: Pick<DecideContext, "root" | "now">): QuestContext => ({
  now: now(),
  cwd: root,
  env: {},
  fetch: globalThis.fetch,
  run: () => Promise.reject(new Error("a rollout only reads what EAS measured")),
  versionControl: noVersionControl,
});

/** Whether an update does well where it runs, and why not: `rule` says what it may crash. */
export const doesWell = async ({
  measured,
  rule: { minLaunches, maxCrashPercent },
  context,
}: {
  measured: Omit<Measured, "hoursOut">;
  rule: Pick<RolloutStep, "minLaunches" | "maxCrashPercent">;
  context: Pick<DecideContext, "root" | "now">;
}): Promise<{ ok: boolean; why?: string }> => {
  const { next } = await decide({
    levels: [
      { name: "unwell" },
      {
        name: "well",
        quests: { Calm: calm({ maxCrashPercent }), Launched: launched({ minLaunches }) },
      },
    ],
    about: { ...measured, hoursOut: 0 },
    context: worldOf(context),
  });
  return next ? { ok: false, why: next.evidence } : { ok: true };
};

/** The step an update goes to next; the last one when it is past them all. */
export const nextStep = (steps: readonly RolloutStep[], percentage: number): RolloutStep =>
  steps.find(({ to }) => to > percentage) ?? steps.at(-1) ?? RolloutStepSchema.parse({ to: 100 });

/** The next move for an update reaching part of users: the next step once it earned it, else stay. */
export const rolloutAdvice = async ({
  step: { to, minLaunches, maxCrashPercent, minHours },
  measured,
  context,
}: {
  step: RolloutStep;
  measured: Measured;
  context: Pick<DecideContext, "root" | "now">;
}): Promise<{ suggested: number | "stay"; why: string }> => {
  const { next } = await decide({
    levels: [
      { name: "stay" },
      {
        name: `${to}%`,
        quests: {
          Calm: calm({ maxCrashPercent }),
          Launched: launched({ minLaunches }),
          "Out long enough": outLongEnough({ minHours }),
        },
      },
    ],
    about: measured,
    context: worldOf(context),
  });
  return next
    ? { suggested: "stay", why: `${next.evidence}: ${ADVICE[next.quest] ?? "wait"}` }
    : { suggested: to, why: `healthy for ${timeOut(measured.hoursOut)}: widen it` };
};
