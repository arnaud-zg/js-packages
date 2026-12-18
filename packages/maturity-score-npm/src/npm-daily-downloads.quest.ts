import { defineQuest, z } from "maturity-score/plugin";

const DAY = 86_400_000;
const day = (date: Date) => date.toISOString().slice(0, 10);
const count = (n: number) => n.toLocaleString("en-US");

/**
 * Used every day: on a typical day of the last `days`, the lead package gets `perDay` npm downloads
 * or more. A typical day is the middle one once the days are sorted, so a release-day spike from
 * mirrors and crawlers moves it by one day at most. A package npm does not know is not met.
 */
export const npmDailyDownloads = defineQuest({
  options: z.object({
    perDay: z.number().int().min(1).default(20).describe("Downloads needed on a typical day"),
    days: z.number().int().min(1).default(30).describe("Days looked at, up to yesterday"),
  }),
  check: async (subject, { perDay, days }, { now, fetch }) => {
    const name = subject.names[0] ?? subject.id;
    const from = day(new Date(now.getTime() - days * DAY));
    const to = day(new Date(now.getTime() - DAY));
    const response = await fetch(`https://api.npmjs.org/downloads/range/${from}:${to}/${name}`);
    if (response.status === 404) return { met: false, evidence: "not on npm" };
    if (!response.ok) throw new Error(`npm answered ${response.status}`);
    const { downloads } = (await response.json()) as { downloads: { downloads: number }[] };
    const sorted = downloads.map((d) => d.downloads).sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const shown = `${count(typical)} downloads on a typical day, last ${days} days`;
    return typical >= perDay
      ? { met: true, evidence: shown }
      : { met: false, evidence: `${shown}; needs ${count(perDay)}` };
  },
});
