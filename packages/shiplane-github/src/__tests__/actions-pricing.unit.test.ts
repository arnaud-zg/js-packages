import { describe, expect, it } from "vitest";

import { actionsMinutes, billedMinutes } from "../actions-pricing";

describe("what GitHub Actions takes from a plan", () => {
  const usageOf = (repositoryName: string, grossAmount: number, sku = "Actions Linux") => ({
    repositoryName,
    grossAmount,
    sku,
    unitType: "Minutes",
  });
  // October 2026's usage report for acme, trimmed: 216 Linux minutes at $0.006.
  const OCTOBER = [
    usageOf("api", 1.296),
    { ...usageOf("api", 0.4, "Actions storage"), unitType: "GigabyteHours" },
  ];

  it("given 216 Linux minutes on the Free plan, when read, then 1,784 of 2,000 are left", () => {
    expect(actionsMinutes("free", OCTOBER, [])).toEqual({ used: 216, included: 2000, left: 1784 });
  });

  it("given a personal Pro plan, when read, then 3,000 are included", () => {
    expect(actionsMinutes("pro", OCTOBER, [])?.included).toBe(3000);
  });

  it("given macOS minutes too, when read, then they count for the Linux minutes they cost", () => {
    const usage = [...OCTOBER, usageOf("mobile", 0.6, "Actions macOS")];

    expect(actionsMinutes("free", usage, [])?.used).toBe(316);
  });

  it("given runs in a public repository, when read, then they use nothing: GitHub runs them for free", () => {
    const usage = [...OCTOBER, usageOf("docs", 6)];

    expect(actionsMinutes("free", usage, ["docs"])?.used).toBe(216);
  });

  it("given a larger runner in a public repository, when read, then it counts: GitHub bills it", () => {
    const usage = [...OCTOBER, usageOf("docs", 0.6, "Linux 4-core")];

    expect(actionsMinutes("team", usage, ["docs"])?.used).toBe(316);
  });

  it("given a repository named with its owner, when read, then it is still known as public", () => {
    expect(actionsMinutes("team", [usageOf("acme/docs", 6)], ["docs"])?.used).toBe(0);
  });

  it("given more used than included, when read, then none are left rather than a negative count", () => {
    expect(actionsMinutes("free", [usageOf("api", 13.8)], [])?.left).toBe(0);
  });

  it("given a plan with no known allowance, when read, then nothing is claimed", () => {
    expect(actionsMinutes("custom", OCTOBER, [])).toBeNull();
  });

  it("given the landing deploy's two jobs, when billed, then each rounds up to the minute", () => {
    expect(
      billedMinutes([
        { startedAt: "2026-10-11T08:23:37Z", completedAt: "2026-10-11T08:25:43Z" },
        { startedAt: "2026-10-11T08:25:46Z", completedAt: "2026-10-11T08:26:10Z" },
        { startedAt: "2026-10-11T08:27:00Z", completedAt: null },
      ]),
    ).toBe(4);
  });
});
