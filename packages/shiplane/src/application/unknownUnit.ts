import type { ReleaseUnit } from "../domain/unit";
import type { ReleaseContext } from "./context";
import { didYouMean } from "./config/problem";
import { listed } from "./say";
import { decideContext, jobInput, moduleOf, unitPath } from "./targets";

/** The names a unit ships under, one per step, as its module says with no network. */
const placesOf = (context: ReleaseContext, unit: ReleaseUnit): string[] => {
  const module = moduleOf(context, unit);
  if (!module?.target) return [];
  return unitPath(context, unit).path.flatMap((environment) => {
    const at = { tag: "", environment, commit: "", defaultBranch: "main" };
    try {
      const target = module.target?.(decideContext(context), jobInput(context, module, unit, at));
      return target ? [target.name] : [];
    } catch {
      // A hint never hides the error it goes with.
      return [];
    }
  });
};

/** What a name that is no unit most likely meant: the units shipping there, else the closest one. */
const hintFor = (name: string, units: readonly ReleaseUnit[], context?: ReleaseContext) => {
  const there = context ? units.filter((unit) => placesOf(context, unit).includes(name)) : [];
  if (there.length === 0) {
    const close = didYouMean(
      name,
      units.map((unit) => unit.name),
    );
    return close ? [`"${name}": ${close}`] : [];
  }
  const where = listed(there.map((unit) => `${unit.name} (${unit.dir})`));
  return there.length === 1
    ? [`"${name}" is where ${where} ships. To ship that, type: ${there[0]?.name}`]
    : [`"${name}" is where ${where} ship. To ship one, type its name`];
};

/**
 * Why names that are no unit are refused, one line each, the same for every command; null when all
 * are known. It only suggests: no other unit is ever taken in their place.
 */
export const unknownUnits = (
  names: readonly string[],
  units: readonly ReleaseUnit[],
  context?: ReleaseContext,
): string[] | null => {
  const unknown = names.filter((name) => !units.some((unit) => unit.name === name));
  if (unknown.length === 0) return null;
  return [
    `unknown unit${unknown.length === 1 ? "" : "s"} ${listed(unknown.map((name) => `"${name}"`))}`,
    ...unknown.flatMap((name) => hintFor(name, units, context)),
    `A unit's name is its folder's, or the name: in its unit file. Known units: ${units.map(({ name }) => name).join(", ")}`,
  ];
};
