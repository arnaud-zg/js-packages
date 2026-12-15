import type { RecordDetails, SavedDeploy } from "./deployRecord";
import { branchSlug, branchTag } from "./branchRelease";
import { TRY } from "./releasePath";

/** The shortest name any host takes for a branch: Cloudflare Pages cuts its addresses there. */
const MAX_NAME = 28;
/** What a branch of that name would take from users, whatever the release path holds. */
const TAKEN = ["main", "master", "latest"];

const cut = (name: string) => name.slice(0, MAX_NAME).replace(/-+$/, "");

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
    const { unit, version, branch, provider, target, url } = details;
    return [{ unit, version, branch, provider, target, url, at }];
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
