/** A version as three numbers; a missing part, or `x`, reads as 0 here and as "any" in a range. */
type Version = [number, number, number];

const VERSION = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:[-+].*)?$/;

/** `v22.23.2` as numbers, or null when it is no version. */
export const parseVersion = (text: string): Version | null => {
  const match = VERSION.exec(text.trim());
  if (!match) return null;
  const parts = match.slice(1, 4).map((part) => (part && /^\d+$/.test(part) ? Number(part) : 0));
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
};

/** How many of a partial version's parts were written: `22` is 1, `22.4` is 2, `22.x` is 1. */
const written = (text: string) => {
  const match = VERSION.exec(text.trim());
  if (!match) return 0;
  const parts = match.slice(1, 4);
  const firstWild = parts.findIndex((part) => !/^\d+$/.test(String(part)));
  return firstWild === -1 ? 3 : firstWild;
};

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The first version past a partial one: `22` → 23.0.0, `22.4` → 22.5.0. */
const after = (version: Version, parts: number): Version => {
  if (parts <= 1) return [version[0] + 1, 0, 0];
  if (parts === 2) return [version[0], version[1] + 1, 0];
  return [version[0], version[1], version[2] + 1];
};

type Test = (version: Version) => boolean;

/** One comparator of a range, such as `>=22.23.4`, `^20`, `~18.2` or `22.x`; null when unread. */
const comparator = (text: string): Test[] | null => {
  const match = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(text);
  if (!match) return null;
  const [, operator = "", rest = ""] = match;
  const bound = parseVersion(rest);
  if (!bound) return null;
  const parts = written(rest);
  if (parts === 0) return [() => true];
  const at = (test: (order: number) => boolean) => (version: Version) =>
    test(compare(version, bound));
  switch (operator) {
    case ">=":
      return [at((order) => order >= 0)];
    case ">":
      return [(version) => compare(version, after(bound, parts)) >= 0];
    case "<":
      return [at((order) => order < 0)];
    case "<=":
      return [(version) => compare(version, after(bound, parts)) < 0];
    case "^": {
      const leading = bound[0] > 0 || parts === 1 ? 1 : bound[1] > 0 || parts === 2 ? 2 : 3;
      return [at((order) => order >= 0), (version) => compare(version, after(bound, leading)) < 0];
    }
    case "~":
      return [
        at((order) => order >= 0),
        (version) => compare(version, after(bound, Math.min(parts, 2))) < 0,
      ];
    default:
      return [at((order) => order >= 0), (version) => compare(version, after(bound, parts)) < 0];
  }
};

/** One `||` branch: comparators all met, a hyphen range `a - b` included; null when unread. */
const branch = (text: string): Test[] | null => {
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text);
  if (hyphen) {
    const low = comparator(`>=${hyphen[1] ?? ""}`);
    const high = comparator(`<=${hyphen[2] ?? ""}`);
    return low && high ? [...low, ...high] : null;
  }
  const tests: Test[] = [];
  for (const part of text.replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1").split(/\s+/)) {
    if (part === "") continue;
    const read = comparator(part);
    if (!read) return null;
    tests.push(...read);
  }
  return tests;
};

/**
 * Whether a version meets an `engines` range, such as `>=22.23.4` or `^20.19 || >=22.12`; null
 * when the range is one this cannot read, so a caller never stops a release on a guess.
 */
export const satisfies = (version: string, range: string): boolean | null => {
  const parsed = parseVersion(version);
  if (!parsed) return null;
  const branches = range.split("||").map((text) => branch(text.trim()));
  if (branches.some((tests) => tests === null)) return null;
  return branches.some((tests) => (tests ?? []).every((test) => test(parsed)));
};

/** The newest of these versions, such as `v22.12.0` over `v20.19.1`; undefined when none reads. */
export const newest = (versions: readonly string[]): string | undefined =>
  versions
    .map((text) => ({ text, version: parseVersion(text) }))
    .filter((read): read is { text: string; version: Version } => read.version !== null)
    .sort((a, b) => compare(b.version, a.version))[0]?.text;
