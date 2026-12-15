import type { Environment } from "./environment";
import { previousTag, tagName, versionIn } from "./tags";
import { compareVersions } from "./versions";

/** Whether a version is one users never get: `1.3.0-<step>.1`. */
export const isPrerelease = (version: string) => version.includes("-");

/** The version a release gives its users, whatever step it is at: `1.3.0` of `1.3.0-<step>.1`. */
export const releasedAs = (version: string) => version.split("-")[0] ?? version;

/** `1.3.0-<step>.<n>`: the version a step before the last one runs. */
export const stepVersion = (next: string, step: Environment, n: number) => `${next}-${step}.${n}`;

/** The step a test version was made for; null for any other version. */
export const stepOf = (version: string): Environment | null =>
  /^\d+\.\d+\.\d+-(.+)\.\d+$/.exec(version)?.[1] ?? null;

/** Every version of a unit a step ever had a tag for, newest first. */
export const taggedOn = (
  tags: Iterable<string>,
  { unit, step, format }: { unit: string; step: Environment; format: string },
) =>
  [...tags]
    .flatMap((tag) => versionIn(tag, unit, format) ?? [])
    .filter((version) => stepOf(version) === step)
    .sort((left, right) => compareVersions(right, left));

/**
 * The tag a test version follows on its own step: `1.3.0-<step>.0` for `1.3.0-<step>.1`. The first
 * one a release has there follows the last version users got. Null when there was none.
 */
export const previousOnStep = ({
  tags,
  unit,
  version,
  format,
}: {
  tags: ReadonlySet<string>;
  unit: string;
  version: string;
  format: string;
}) => {
  const step = stepOf(version);
  const before =
    step === null
      ? undefined
      : taggedOn(tags, { unit, step, format }).find(
          (tagged) =>
            releasedAs(tagged) === releasedAs(version) && compareVersions(tagged, version) < 0,
        );
  return before === undefined
    ? previousTag({ tags, unit, version: releasedAs(version), format })
    : tagName(unit, before, format);
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The next free `<n>` of `<next>-<step>.<n>`, from the versions the registry already holds. */
export const nextNumber = ({
  published,
  next,
  step,
}: {
  published: readonly string[];
  next: string;
  step: Environment;
}) => {
  const numbered = new RegExp(`^${escape(next)}-${escape(step)}\\.(\\d+)$`);
  return published.reduce((free, version) => {
    const taken = numbered.exec(version)?.[1];
    return taken === undefined ? free : Math.max(free, Number(taken) + 1);
  }, 0);
};

/**
 * The packages of a fixed group, such as changesets' `fixed`, share the highest of their next free
 * numbers, so each publishes `0.6.0-<step>.3` and none reuses a number its registry took. A
 * package in no group keeps its own.
 */
export const sharedNumbers = <T extends { name: string; number: number }>(
  packages: readonly T[],
  groups: readonly (readonly string[])[],
): T[] => {
  const groupOf = (name: string) => groups.findIndex((group) => group.includes(name));
  const highest = new Map<number, number>();
  packages.forEach(({ name, number }) => {
    const group = groupOf(name);
    if (group >= 0) highest.set(group, Math.max(number, highest.get(group) ?? 0));
  });
  return packages.map((item) => ({
    ...item,
    number: highest.get(groupOf(item.name)) ?? item.number,
  }));
};

/**
 * The version a step takes next. A tag of the same version on this commit that never shipped is
 * taken again; else the next number neither a tag nor the registry holds, so none is ever reused.
 */
export const nextStepVersion = ({
  next,
  step,
  unit,
  format,
  commits,
  published,
  commit,
  shipped,
}: {
  /** What the release will be: `1.3.0`. */
  next: string;
  step: Environment;
  unit: string;
  format: string;
  /** Each tag of the step, with its commit. */
  commits: ReadonlyMap<string, string | null>;
  /** The versions its registry holds; none for an app. */
  published: readonly string[];
  commit: string;
  /** The versions that shipped, or are shipping: their number is spent. A failed one ships again. */
  shipped: ReadonlySet<string>;
}): { version: string; number: number; tagged: boolean } => {
  const versions = taggedOn(commits.keys(), { unit, step, format });
  const number = nextNumber({ published: [...versions, ...published], next, step });
  const last = number === 0 ? undefined : stepVersion(next, step, number - 1);
  const left =
    last !== undefined &&
    !shipped.has(last) &&
    !published.includes(last) &&
    commits.get(tagName(unit, last, format)) === commit;
  return left
    ? { version: last, number: number - 1, tagged: true }
    : { version: stepVersion(next, step, number), number, tagged: false };
};
