import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { updateHealth } from "../analyse";
import { DEFAULT_ROLLOUT, nextStep, rolloutAdvice, RolloutSchema } from "../rollout";

const context = { root: "/repo", now: () => new Date("2026-12-17T12:00:00Z") };

describe("an update's health on preview", () => {
  const health = (ios: [number, number], android: [number, number]) =>
    updateHealth({
      launches: [
        { platform: "ios", installs: ios[0], failedInstalls: ios[1] },
        { platform: "android", installs: android[0], failedInstalls: android[1] },
      ],
      context,
    });

  it("given launches on both platforms and no crash, when judged, then it looks well", async () => {
    expect(await health([3, 0], [12, 0])).toEqual({
      ok: true,
      summary: "iOS 3 launches, 0 crashes · Android 12 launches, 0 crashes",
    });
  });

  it("given one crash, when judged, then it looks unwell and says how many", async () => {
    expect(await health([1, 0], [12, 1])).toMatchObject({
      ok: false,
      why: "1 crash since it went out",
    });
  });

  it("given nobody launched it yet, when judged, then it looks unwell: preview never ran it", async () => {
    expect(await health([0, 0], [0, 0])).toMatchObject({
      ok: false,
      why: "nobody has launched it yet",
    });
  });
});

describe("the next step of a production rollout", () => {
  const healthy = { percentage: 10, launches: 460, crashes: 0, hoursOut: 48 };
  const advise = (
    { percentage, ...measured }: typeof healthy,
    steps: Parameters<typeof RolloutSchema.parse>[0] = undefined,
  ) => rolloutAdvice({ step: nextStep(RolloutSchema.parse(steps), percentage), measured, context });

  describe("given an app that names no rule", () => {
    it.each([
      ["10% healthy for two days", {}, 25, "healthy for 2 days: widen it"],
      ["50% healthy", { percentage: 50 }, 100, "healthy for 2 days: widen it"],
      [
        "a crash",
        { crashes: 1 },
        "stay",
        "1 crash since it went out: look before widening, or roll back",
      ],
      ["no launch", { launches: 0 }, "stay", "nobody has launched it yet: wait for launches"],
      ["three hours out", { hoursOut: 3 }, "stay", "out for 3 hours of 24 hours: give it time"],
    ])("when %s, then it suggests what it always did", async (_case, seen, suggested, why) => {
      expect(await advise({ ...healthy, ...seen })).toEqual({ suggested, why });
    });
  });

  describe("given an app with its own rules", () => {
    const own = [
      { to: 5, minHours: 1 },
      { to: 30, minLaunches: 1000, maxCrashPercent: 0.5, minHours: 6 },
      { to: 100, minLaunches: 10000, maxCrashPercent: 0.1, minHours: 72 },
    ];
    const seen = { percentage: 5, launches: 100_000, crashes: 1, hoursOut: 7 };

    it("when one launch in 100,000 crashed, then it still widens", async () => {
      expect((await advise(seen, own)).suggested).toBe(30);
    });

    it("when too many crashed, then it stays and says how many are allowed", async () => {
      expect(await advise({ ...seen, launches: 990, crashes: 10 }, own)).toEqual({
        suggested: "stay",
        why: "10 crashes since it went out (1% of launches, 0.5% allowed): look before widening, or roll back",
      });
    });

    it("when too few launched it, then it stays and counts them", async () => {
      expect((await advise({ ...seen, launches: 400, crashes: 0 }, own)).why).toBe(
        "400 of 1000 launches: wait for launches",
      );
    });

    it("when it is at 30%, then the rule of the last step decides", async () => {
      expect((await advise({ ...seen, percentage: 30 }, own)).why).toBe(
        "out for 7 hours of 3 days: give it time",
      );
    });
  });

  it.each([
    [[{ to: 50 }, { to: 25 }, { to: 100 }], "each step reaches more people"],
    [[{ to: 50 }], "the last step reaches everyone"],
    [[], "expected array to have >=1 items"],
  ])("given the steps %j, then they are refused", (steps, message) => {
    expect(RolloutSchema.safeParse(steps).error?.message).toContain(message);
  });

  it("given no steps, then they are the ones it always had", () => {
    expect(DEFAULT_ROLLOUT.map(({ to }) => to)).toEqual([10, 25, 50, 100]);
  });

  it("given the rules the README shows, then they load", () => {
    const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
    const [, written = ""] = /```yaml\n(rollout:[\s\S]*?)```/.exec(readme) ?? [];
    const { rollout } = parse(written) as { rollout: unknown };

    expect(RolloutSchema.parse(rollout).map(({ to }) => to)).toEqual([10, 50, 100]);
  });
});
