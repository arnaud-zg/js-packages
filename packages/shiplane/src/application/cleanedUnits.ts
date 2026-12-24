import type { Release } from "./config/loadRelease";

/**
 * The units whose release takes down their finished tries: none with `cleanTries: false`. A package
 * is left out, as npm lets a runner remove a tag only where its owner allowed it: `shiplane try`
 * offers to.
 */
export const cleanedUnits = ({
  cleanTries = true,
  modules,
  units,
}: Pick<Release, "cleanTries" | "modules" | "units">): ReadonlySet<string> => {
  const cleaned = modules.filter(
    ({ tries, capability, releaseOnly }) =>
      cleanTries && tries === "own" && capability !== "package-registry" && !releaseOnly,
  );
  return new Set(
    units.flatMap(({ name, module }) => (cleaned.some((one) => one.name === module) ? [name] : [])),
  );
};
