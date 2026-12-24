import type { RecordDetails, SavedDeploy } from "./deployRecord";
import type { Environment } from "./environment";
import { branchSlug, branchTag } from "./branchName";
import { TRY } from "./releasePath";

/** The shortest name any host takes for a branch: Cloudflare Pages cuts its addresses there. */
const MAX_NAME = 28;
/** What a branch of that name would take from users, whatever the release path holds. */
const TAKEN = ["main", "master", "latest"];

const cut = (name: string) => name.slice(0, MAX_NAME).replace(/-+$/, "");

/** How long a try with no pull request stays up before a release may take it down. */
export const FORGOTTEN_AFTER_DAYS = 7;

/** How a branch names its try: the whole branch, or what follows its last `/`. */
export const TRY_NAMES = ["branch", "last-part"] as const;

/** The config's `tries`: how each is named, and the step whose release takes the finished ones down. */
export interface TryRules {
  name?: (typeof TRY_NAMES)[number];
  removeOn?: Environment;
}

/** What names a try: `sprint-05` of `team/app/sprint-05` when only the last part counts. */
export const namedBy = (branch: string, rule: TryRules["name"] = "branch") =>
  (rule === "last-part" ? branch.split("/").filter(Boolean).at(-1) : undefined) ?? branch;

/**
 * The name a branch is tried under, the same on every host: its npm tag, its address, its folder.
 * Never one a step or the default branch holds: a branch called as a step would ship over it.
 */
export const tryName = (branch: string, reserved: readonly string[] = []) => {
  const name = cut(branchTag(branchSlug(branch)));
  return [...TAKEN, ...reserved].includes(name) ? cut(`${TRY}-${name}`) : name;
};

/** A try still up, from its record. */
export interface LiveTry {
  unit: string;
  version: string;
  branch: string;
  /** The name it went under; unset on a record written before shiplane kept it. */
  under?: string;
  provider: string;
  target: string;
  url: string | null;
  /** When it shipped, as an ISO date. */
  at: string;
}

/**
 * The tries still up, from their records, newest first. `placeOf` names what a try replaces: the
 * newest record on a place is what it holds, and one that says it was removed leaves it empty.
 */
export const liveTries = (
  records: readonly SavedDeploy[],
  placeOf: (details: RecordDetails) => string,
): LiveTry[] => {
  const seen = new Set<string>();
  return records.flatMap(({ details, status, at }) => {
    if (details?.environment !== TRY || status === "failed") return [];
    const place = placeOf(details);
    if (seen.has(place)) return [];
    seen.add(place);
    if (details.removed) return [];
    const { unit, version, branch, under, provider, target, url } = details;
    return [{ unit, version, branch, ...(under ? { under } : {}), provider, target, url, at }];
  });
};

/** Tries by branch, in the order they come: the newest first. */
export const byBranch = (tries: readonly LiveTry[]) => {
  const branches = new Map<string, LiveTry[]>();
  tries.forEach((entry) =>
    branches.set(entry.branch, [...(branches.get(entry.branch) ?? []), entry]),
  );
  return branches;
};
