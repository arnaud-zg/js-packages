import { describe, expect, it } from "vitest";

import type { RunJob } from "../../ports/ci-pipeline.port";
import { elapsed, runProgress } from "../runProgress";

const job = (name: string, state: RunJob["state"], steps: RunJob["steps"] = []): RunJob => ({
  name,
  state,
  steps,
});

describe("how far a run is", () => {
  it("given a job halfway through its steps, when read, then it counts the steps ended and names the one going", () => {
    const jobs = [
      job("ship", "running", [
        { name: "Checkout", state: "succeeded" },
        { name: "Setup", state: "skipped" },
        { name: "Deploy", state: "running" },
        { name: "Record", state: "waiting" },
      ]),
    ];

    expect(runProgress(jobs)).toEqual({
      done: 2,
      total: 4,
      now: "ship › Deploy",
      failedAt: undefined,
    });
  });

  it("given a job that failed at a step, when read, then it names that step", () => {
    const jobs = [
      job("build", "failed", [
        { name: "Install", state: "succeeded" },
        { name: "pnpm build", state: "failed" },
      ]),
    ];

    expect(runProgress(jobs).failedAt).toBe("build › pnpm build");
  });

  it("given jobs that list no steps, when read, then each job counts as one step", () => {
    expect(runProgress([job("a", "succeeded"), job("b", "running")])).toEqual({
      done: 1,
      total: 2,
      now: "b",
      failedAt: undefined,
    });
  });

  it("given no job yet, when read, then nothing is done of nothing", () => {
    expect(runProgress([])).toEqual({ done: 0, total: 0, now: undefined, failedAt: undefined });
  });
});

describe("how long a run has gone", () => {
  it("given milliseconds, when said, then it reads minutes and two-digit seconds", () => {
    expect(elapsed(0)).toBe("0m00s");
    expect(elapsed(125_400)).toBe("2m05s");
    expect(elapsed(-5)).toBe("0m00s");
  });
});
