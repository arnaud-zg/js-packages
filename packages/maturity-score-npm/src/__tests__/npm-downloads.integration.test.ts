import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { npmDownloads } from "../npm-downloads.quest";

const API = "https://api.npmjs.org/downloads/point";
const subject = sampleSubject({ id: "shiplane", names: ["shiplane", "@shiplane/npm"] });
const months = (sep: number, oct: number, nov: number) =>
  fakeContext({
    fetch: {
      [`${API}/2026-09-01:2026-09-30/shiplane`]: { downloads: sep },
      [`${API}/2026-10-01:2026-10-31/shiplane`]: { downloads: oct },
      [`${API}/2026-11-01:2026-11-30/shiplane`]: { downloads: nov },
    },
  });

describe("Popular, read from the npm downloads API", () => {
  it("given one month over the bar, then it shows each month and what is needed", async () => {
    const answer = await npmDownloads().check(subject, months(0, 281, 8698));

    expect(answer).toEqual({ met: false, evidence: "0 · 281 · 8,698 a month, needs 5,000 each" });
  });

  it("given 3 full months over the bar, then it is met, counting the family's lead only", async () => {
    expect(await npmDownloads().check(subject, months(5000, 6100, 8698))).toEqual({
      met: true,
      evidence: "5,000 · 6,100 · 8,698 a month",
    });
  });

  it("given a package npm does not know, then it is not on npm", async () => {
    expect(await npmDownloads().check(sampleSubject(), months(1, 1, 1))).toEqual({
      met: false,
      evidence: "not on npm",
    });
  });

  it("given npm failing, then it throws so the last answer is kept", async () => {
    const down = {
      ...months(1, 1, 1),
      fetch: () => Promise.resolve(new Response("", { status: 503 })),
    };

    await expect(npmDownloads().check(subject, down)).rejects.toThrow("npm answered 503");
  });
});

questContract("npmDownloads", () => npmDownloads(), { subject, context: months(1, 2, 3) });
