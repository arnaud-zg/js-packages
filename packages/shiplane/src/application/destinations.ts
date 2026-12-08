import type { Release } from "./config/loadRelease";
import { destinationsOf } from "../domain/deploys";
import { deploysApps } from "./chooseEnvironments";

type Apps = Pick<Release, "modules" | "units" | "appFlow">;

/** The modules a release's apps deploy with, in config order. */
const appModules = ({ modules, units }: Apps) =>
  modules.filter(
    (module) => deploysApps(module) && units.some((unit) => unit.module === module.name),
  );

/** The release's destinations, platform by platform: where a run keeps that platform's secrets. */
export const destinations = (release: Apps) =>
  destinationsOf(
    [...new Set(appModules(release).map(({ provider }) => provider))],
    release.appFlow.path,
  );

/** The environment and apps a run at a destination ships; null for any name that is no destination. */
export const atDestination = (release: Apps, name: string) => {
  const [provider, environment = ""] = name.split("/");
  const modules = appModules(release).filter((module) => module.provider === provider);
  if (modules.length === 0 || !release.appFlow.path.includes(environment)) return null;
  const units = release.units.filter((unit) => modules.some(({ name: on }) => on === unit.module));
  return { environment, units: units.map((unit) => unit.name) };
};
