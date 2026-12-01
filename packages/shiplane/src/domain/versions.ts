import type { BumpLevel } from "./changes";

/** A version as its release numbers and its prerelease: `1.0.0-beta.2` is [1, 0, 0] and `beta.2`. */
const partsOf = (version: string) => {
  const [release = ""] = version.split("-", 1);
  return {
    numbers: release.split(".").map((part) => Number.parseInt(part, 10) || 0),
    prerelease: version.slice(release.length + 1),
  };
};

/**
 * Negative, zero or positive, like a sort comparator, by semver precedence: "0.1.10" is after
 * "0.1.9", "beta.10" after "beta.2", and a prerelease before its release: "1.0.0-beta.2" < "1.0.0".
 */
export const compareVersions = (left: string, right: string): number => {
  const leftParts = partsOf(left);
  const rightParts = partsOf(right);
  const length = Math.max(leftParts.numbers.length, rightParts.numbers.length);
  const difference = Array.from(
    { length },
    (_, index) => (leftParts.numbers[index] ?? 0) - (rightParts.numbers[index] ?? 0),
  ).find((part) => part !== 0);
  if (difference !== undefined) return difference;

  const [leftPre, rightPre] = [leftParts.prerelease, rightParts.prerelease];
  // A release has no prerelease and comes after every one of its own.
  if (!leftPre || !rightPre) return Number(!leftPre) - Number(!rightPre);
  // Identifiers in order, numbers by value: alpha < beta < beta.2 < beta.10 < rc.1.
  return leftPre.localeCompare(rightPre, "en", { numeric: true });
};

export const nextPatch = (version: string) => {
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
  return `${major}.${minor}.${patch + 1}`;
};

/** The version one bump of `level` after `version`. */
export const nextVersion = (version: string, level: BumpLevel) => {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  if (level === "major") return `${major + 1}.0.0`;
  if (level === "minor") return `${major}.${minor + 1}.0`;
  return nextPatch(version);
};
