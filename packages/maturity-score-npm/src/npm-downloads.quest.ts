import { defineQuest, monthStart, z } from "maturity-score/plugin";

const day = (date: Date) => date.toISOString().slice(0, 10);
const count = (n: number) => n.toLocaleString("en-US");

/** The full calendar months before `now`, oldest first: `[start, end]` each. */
const lastMonths = (now: Date, months: number): [string, string][] =>
  Array.from({ length: months }, (_, i) => {
    const start = monthStart(now, months - i);
    const end = new Date(monthStart(now, months - i - 1).getTime() - 86_400_000);
    return [day(start), day(end)];
  });

/**
 * Popular: `perMonth` npm downloads or more in each of the last `months` full months, for the lead
 * package. A package npm does not know is not met.
 */
export const npmDownloads = defineQuest({
  options: z.object({
    perMonth: z.number().int().min(1).default(5000).describe("Downloads needed each month"),
    months: z.number().int().min(1).default(3).describe("Full months in a row"),
    registry: z.string().url().default("https://api.npmjs.org").describe("The npm downloads API"),
  }),
  check: async (subject, { perMonth, months, registry }, { now, fetch }) => {
    const name = subject.names[0] ?? subject.id;
    const counts: number[] = [];
    for (const [start, end] of lastMonths(now, months)) {
      const response = await fetch(`${registry}/downloads/point/${start}:${end}/${name}`);
      if (response.status === 404) return { met: false, evidence: "not on npm" };
      if (!response.ok) throw new Error(`npm answered ${response.status}`);
      counts.push(((await response.json()) as { downloads: number }).downloads);
    }
    const shown = `${counts.map(count).join(" · ")} a month`;
    return counts.every((n) => n >= perMonth)
      ? { met: true, evidence: shown }
      : { met: false, evidence: `${shown}, needs ${count(perMonth)} each` };
  },
});
