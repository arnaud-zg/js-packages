import { z } from "zod";

import { defineQuest } from "../../application/define-quest";

const parts = (version: string) => version.split(/[.+-]/).slice(0, 3).map(Number);

/** -1, 0 or 1: how `a` compares to `b`, by major, minor and patch. */
export const compareVersions = (a: string, b: string): number => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i += 1) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
};

/** Met when the subject's version is `atLeast` or later: `version({ atLeast: "1.0.0" })`. */
export const version = defineQuest({
  options: z.object({
    atLeast: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .default("1.0.0")
      .describe("The lowest version that meets it"),
  }),
  check: (subject, { atLeast }) =>
    Promise.resolve(
      subject.version === undefined
        ? { met: false, evidence: "no version" }
        : compareVersions(subject.version, atLeast) >= 0
          ? { met: true, evidence: `on ${subject.version}` }
          : { met: false, evidence: `release ${atLeast} (on ${subject.version})` },
    ),
});
