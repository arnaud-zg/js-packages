import type { CiMinutes } from "shiplane/plugin";

// What GitHub Actions costs: what each plan includes, what is free, how a run is billed.

// What a plan (`pro` is a personal one) includes each month, in minutes of a standard Linux runner.
const INCLUDED_MINUTES: Record<string, number> = {
  free: 2000,
  pro: 3000,
  team: 3000,
  enterprise: 50000,
};
// GitHub counts the allowance in dollars: each runner spends it at its own price.
const LINUX_MINUTE_PRICE = 0.006;
// `Actions Linux` is a standard runner, free in a public repository; `Linux 4-core` is billed anywhere.
const STANDARD_RUNNER = /^actions[ _]/i;

export interface ActionsUsage {
  sku: string;
  unitType: string;
  /** Its price in dollars, before what the plan includes is taken off. */
  grossAmount: number;
  repositoryName?: string | undefined;
}

/**
 * This month's Actions minutes against the plan's allowance, from GitHub's usage report. Standard
 * runners are free in the public repositories, so their runs there use none of it.
 */
export const actionsMinutes = (
  plan: string,
  usage: readonly ActionsUsage[],
  publicRepositories: readonly string[],
): CiMinutes | null => {
  const included = INCLUDED_MINUTES[plan];
  if (!included) return null;
  const open = new Set(publicRepositories);
  const spent = usage
    .filter(({ unitType }) => unitType.toLowerCase() === "minutes")
    .filter(
      ({ sku, repositoryName = "" }) =>
        !(STANDARD_RUNNER.test(sku) && open.has(repositoryName.replace(/^.*\//, ""))),
    )
    .reduce((sum, { grossAmount }) => sum + grossAmount, 0);
  const used = Math.round(spent / LINUX_MINUTE_PRICE);
  return { used, included, left: Math.max(0, included - used) };
};

/** Minutes GitHub bills for a run: each job rounds up to the minute; unfinished jobs are skipped. */
export const billedMinutes = (jobs: { startedAt: string | null; completedAt: string | null }[]) =>
  jobs.reduce((sum, { startedAt, completedAt }) => {
    if (!startedAt || !completedAt) return sum;
    const seconds = (Date.parse(completedAt) - Date.parse(startedAt)) / 1000;
    return sum + Math.max(1, Math.ceil(seconds / 60));
  }, 0);
