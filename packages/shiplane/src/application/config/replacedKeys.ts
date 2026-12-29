import { STRAIGHT_TO_USERS } from "../../domain/releasePath";
import { isRecord } from "./values";

/** The keys `releasePath` and `shiplane try` replaced, as a config from before them holds them. */
const REPLACED = ["deployApps", "publishPackages", "testRelease", "testComment"] as const;

const [USERS] = STRAIGHT_TO_USERS.path;

const texts = (values: readonly unknown[]) =>
  values.filter((value): value is string => typeof value === "string");

/** The steps `deployApps.promote` went through, in order. */
const promoted = (deployApps: unknown) => {
  const steps = isRecord(deployApps) && Array.isArray(deployApps.promote) ? deployApps.promote : [];
  const found = steps.filter(isRecord).flatMap(({ from, to }) => texts([from, to]));
  return [...new Set(found)].map((name) => JSON.stringify(name));
};

/** The channels packages published on: each a step a release may skip, then its users. */
const published = (publishPackages: unknown) => {
  const channels =
    isRecord(publishPackages) && Array.isArray(publishPackages.channels)
      ? texts(publishPackages.channels)
      : [];
  const before = channels.filter((name) => name !== "latest" && name !== "snapshot");
  return before.length === 0
    ? []
    : [
        ...before.map((name) => `{ name: ${JSON.stringify(name)}, optional: true }`),
        JSON.stringify(USERS),
      ];
};

/** `flow.autoMerge` merged the release PRs started from a laptop, and `autoRelease` those of a run. */
const AUTO_MERGE =
  "flow.autoMerge is now autoRelease, on a step of releasePath: remove autoMerge. To merge release PRs without a review, write { name: " +
  `${JSON.stringify(USERS)}, autoRelease: true }`;

/** What to write in place of the first key of an older config; null when it holds none. */
export const replacedKey = (loaded: Record<string, unknown>): string | null => {
  if (isRecord(loaded.flow) && loaded.flow.autoMerge !== undefined) return AUTO_MERGE;
  const key = REPLACED.find((name) => loaded[name] !== undefined);
  if (key === undefined) return null;
  if (key === "testComment")
    return "testComment is gone: shiplane try writes its own comment, remove it";
  if (loaded.releasePath !== undefined) return `${key} is now releasePath: remove ${key}`;
  const steps = promoted(loaded.deployApps);
  const path = steps.length > 0 ? steps : published(loaded.publishPackages);
  return `${key} is now releasePath. Write: releasePath: [${(path.length > 0 ? path : [JSON.stringify(USERS)]).join(", ")}]`;
};
