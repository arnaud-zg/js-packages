/** A unit that goes with the named ones, and why. */
export interface Linked {
  unit: string;
  /** It shares a changeset or a fixed group with `of`, or `of` uses it. */
  why: "shares" | "used";
  /** The units that bring it. */
  of: string[];
}

interface Links {
  /** The units a person named or picked. */
  names: readonly string[];
  /** The units of each changeset, and of each fixed group. */
  together: readonly (readonly string[])[];
  /** The units each one uses, directly or through other packages. */
  uses: ReadonlyMap<string, ReadonlySet<string>>;
  /** The units the pending changesets move. */
  moving: ReadonlySet<string>;
  /** Whether a unit can be released with the named ones. */
  joins: (unit: string) => boolean;
}

/**
 * The units a release takes along so that no changeset is cut and no code ships unreleased: the ones
 * that share a changeset with a named unit, then what all of those use. It stops at one shared
 * changeset: following each one to the next would release the whole repository. What cannot join is
 * in `waits`.
 */
export const linkedUnits = ({
  names,
  together,
  uses,
  moving,
  joins,
}: Links): { goes: Linked[]; waits: Linked[] } => {
  const free = (unit: string) => moving.has(unit) && !names.includes(unit);
  const sharing = (unit: string) =>
    names.filter((name) => together.some((group) => group.includes(name) && group.includes(unit)));
  const shares = [...moving].filter(free).flatMap((unit): Linked[] => {
    const of = sharing(unit);
    return of.length > 0 ? [{ unit, why: "shares", of }] : [];
  });
  const joined = shares.filter(({ unit }) => joins(unit)).map(({ unit }) => unit);
  const known = new Set(shares.map(({ unit }) => unit));
  const usersOf = (unit: string, among: readonly string[]) =>
    among.filter((user) => uses.get(user)?.has(unit));
  const used = [...moving]
    .filter((unit) => free(unit) && !known.has(unit))
    .flatMap((unit): Linked[] => {
      const named = usersOf(unit, names);
      const of = named.length > 0 ? named : usersOf(unit, joined);
      return of.length > 0 ? [{ unit, why: "used", of }] : [];
    });
  const all = [...shares, ...used];
  return {
    goes: all.filter(({ unit }) => joins(unit)),
    waits: all.filter(({ unit }) => !joins(unit)),
  };
};
