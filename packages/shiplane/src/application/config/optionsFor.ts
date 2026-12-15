import type { Environment } from "../../domain/environment";
import type { ReleaseUnit } from "../../domain/unit";
import { TRY } from "../../domain/releasePath";
import { isPerEnvValue, isRecord, REFERENCE, valueAt } from "./values";

/** The steps a unit follows: the same for every unit, or each its own. */
export type PathOf = readonly Environment[] | ((unit: ReleaseUnit) => readonly Environment[]);

const pathFor = (paths: PathOf, unit: ReleaseUnit) =>
  typeof paths === "function" ? paths(unit) : paths;

/** A value for one step. A try without its own takes the first step's: never what users run. */
const pick = (
  value: Record<Environment, unknown>,
  env: Environment,
  path: readonly Environment[],
) => (env === TRY && !(TRY in value) ? value[path[0] ?? env] : value[env]);

const resolve = (
  value: unknown,
  env: Environment,
  units: readonly ReleaseUnit[],
  { paths, unit }: { paths: PathOf; unit: ReleaseUnit },
): unknown => {
  const path = pathFor(paths, unit);
  const picked = isPerEnvValue(value, path) ? pick(value, env, path) : value;
  if (typeof picked === "string") {
    return picked.replace(REFERENCE, (_match, name: string, key: string) => {
      const other = units.find((unit) => unit.name === name);
      const resolved = other
        ? resolve(valueAt(other.options, key.split(".")), env, units, { paths, unit: other })
        : "";
      return typeof resolved === "string" ? resolved : "";
    });
  }
  if (Array.isArray(picked))
    return picked.map((item) => resolve(item, env, units, { paths, unit }));
  if (isRecord(picked)) {
    return Object.fromEntries(
      Object.entries(picked).map(([key, item]) => [
        key,
        resolve(item, env, units, { paths, unit }),
      ]),
    );
  }
  return picked;
};

/** A unit's options for one environment: per-environment values picked, references filled in. */
export const optionsFor = (
  unit: ReleaseUnit,
  env: Environment,
  units: readonly ReleaseUnit[],
  paths: PathOf,
): Record<string, unknown> => {
  const resolved = resolve(unit.options, env, units, { paths, unit });
  return isRecord(resolved) ? resolved : {};
};

/**
 * The per-environment values of a unit that say where to try it, and those that do not: one place
 * shared by every branch needs each of them, or it would mix a try with a step.
 */
export const tryValues = (
  options: unknown,
  path: readonly Environment[],
  at: readonly string[] = [],
): { named: string[]; missing: string[] } => {
  if (!isRecord(options)) return { named: [], missing: [] };
  if (at.length > 0 && isPerEnvValue(options, path)) {
    const key = at.join(".");
    return TRY in options ? { named: [key], missing: [] } : { named: [], missing: [key] };
  }
  const inside = Object.entries(options).map(([key, value]) =>
    tryValues(value, path, [...at, key]),
  );
  return {
    named: inside.flatMap(({ named }) => named),
    missing: inside.flatMap(({ missing }) => missing),
  };
};
