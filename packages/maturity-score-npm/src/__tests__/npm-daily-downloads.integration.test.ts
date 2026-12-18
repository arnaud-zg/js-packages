import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { npmDailyDownloads } from "../npm-daily-downloads.quest";

const API = "https://api.npmjs.org/downloads/range/2026-11-08:2026-12-07";
const subject = sampleSubject({ id: "shiplane", names: ["shiplane", "@shiplane/npm"] });
const daily = (...counts: number[]) =>
  fakeContext({
    fetch: { [`${API}/shiplane`]: { downloads: counts.map((downloads) => ({ downloads })) } },
  });

describe("Used every day, read from the npm daily downloads API", () => {
  it("given a typical day over the bar, then it is met, counting the family's lead only", async () => {
    expect(await npmDailyDownloads().check(subject, daily(30, 25, 40, 1400, 22))).toEqual({
      met: true,
      evidence: "30 downloads on a typical day, last 30 days",
    });
  });

  it("given release-day spikes over quiet days, then the spikes do not count", async () => {
    expect(await npmDailyDownloads().check(subject, daily(0, 3, 851, 4, 2, 300, 5))).toEqual({
      met: false,
      evidence: "4 downloads on a typical day, last 30 days; needs 20",
    });
  });

  it("given a package npm does not know, then it is not on npm", async () => {
    expect(await npmDailyDownloads().check(sampleSubject(), daily(50))).toEqual({
      met: false,
      evidence: "not on npm",
    });
  });

  it("given npm failing, then it throws so the last answer is kept", async () => {
    const down = { ...daily(1), fetch: () => Promise.resolve(new Response("", { status: 503 })) };

    await expect(npmDailyDownloads().check(subject, down)).rejects.toThrow("npm answered 503");
  });
});

questContract("npmDailyDownloads", () => npmDailyDownloads(), { subject, context: daily(1, 2) });
