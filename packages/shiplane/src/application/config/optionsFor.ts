import type { Environment } from "../../domain/environment";
import type { ReleaseUnit } from "../../domain/unit";
import { isPerEnvValue, isRecord, REFERENCE, valueAt } from "./values";

/** The steps a unit follows: the same for every unit, or each its own. */
export type PathOf = readonly Environment[] | ((unit: ReleaseUnit) => readonly Environment[]);

const pathFor = (paths: PathOf, unit: ReleaseUnit) =>
  typeof paths === "function" ? paths(unit) : paths;

const resolve = (
  value: unknown,
  env: Environment,
  units: readonly ReleaseUnit[],
  { paths, unit }: { paths: PathOf; unit: ReleaseUnit },
): unknown => {
  const picked = isPerEnvValue(value, pathFor(paths, unit)) ? value[env] : value;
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
