import type { ShipItem } from "./deploys";

/** This month's CI minutes against what is included, as the CI pipeline's adapter counts them. */
export interface CiMinutes {
  used: number;
  included: number;
  left: number;
}

export interface MinutesBudget {
  tone: "green" | "yellow" | "red";
  title: string;
  /** What is left, with what this release will spend shaded in. */
  bar: string;
  amount: string;
  pace: string;
  /** The status chip: enough, running short, or about to run out. */
  status: string;
  /** What is left after this release, or null when it spends nothing on CI. */
  after: string | null;
}

const LOW_MINUTES = 100;

const STATUS: Record<MinutesBudget["tone"], string> = {
  green: "● enough minutes this month",
  yellow: "● running short this month",
  red: "● about to run out: deploy from this machine",
};

/**
 * The minutes as the deploy question draws them: a bar of what is left, what this release spends,
 * and where this month ends if the pace so far holds. The allowance covers a calendar month, UTC.
 */
export const minutesBudget = (
  budget: CiMinutes,
  now: Date,
  width = 30,
  spend = 0,
  label = "CI",
): MinutesBudget => {
  const { used, included, left } = budget;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const elapsed = Math.max((now.getTime() - start) / (end - start), 1 / (31 * 24));
  const projected = Math.round(used / elapsed) + spend;
  const leftAfter = Math.max(0, left - spend);
  const month = (format: Intl.DateTimeFormatOptions) =>
    new Date(start).toLocaleDateString("en-US", { ...format, timeZone: "UTC" });
  const lastDay = new Date(end - 1).getUTCDate();
  const filled = Math.round((left / included) * width);
  const filledAfter = Math.round((leftAfter / included) * width);
  const number = (value: number) => value.toLocaleString("en-US");
  const tone: MinutesBudget["tone"] =
    leftAfter < LOW_MINUTES
      ? "red"
      : leftAfter / included < 0.5 || projected > included
        ? "yellow"
        : "green";
  const pace = `At this pace${spend > 0 ? ", with this release," : ""} about ${number(projected)} used by ${month({ month: "long" })} ${lastDay}`;
  return {
    tone,
    title: `${label} minutes · ${month({ month: "long", year: "numeric" })}`,
    bar: `${"█".repeat(filledAfter)}${"▒".repeat(filled - filledAfter)}${"░".repeat(width - filled)}`,
    amount: `${number(left)} of ${number(included)} left · ${Math.round((used / included) * 100)}% used`,
    pace:
      projected > included
        ? `${pace}, over the ${number(included)} included: prefer this machine.`
        : `${pace}, within the ${number(included)} included.`,
    status: STATUS[tone],
    after:
      spend > 0
        ? `This release: about ${spend} min on ${label}, about ${number(leftAfter)} left after it`
        : null,
  };
};

// A deploy with no measured run and no typical figure: about what a small web deploy bills.
const FALLBACK_MINUTES = 5;

/**
 * What the CI path costs for these items: each workflow's recent runs when measured, typical
 * figures otherwise. An EAS build runs on EAS and costs no Actions minutes.
 */
export const deployEstimate = (
  items: ShipItem[],
  measured: Partial<Record<string, number[]>>,
  typical: Record<string, number>,
) => {
  const lines = items
    .filter(({ kind }) => kind !== "build")
    .map(({ app }) => {
      const runs = measured[app] ?? [];
      return runs.length > 0
        ? { app, minutes: Math.ceil(runs.reduce((a, b) => a + b, 0) / runs.length), measured: true }
        : { app, minutes: typical[app] ?? FALLBACK_MINUTES, measured: false };
    });
  return { total: lines.reduce((sum, { minutes }) => sum + minutes, 0), lines };
};
