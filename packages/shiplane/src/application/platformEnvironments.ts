import type { Release } from "./config/loadRelease";
import { providerEnvironments } from "../domain/deploys";
import { deploysApps } from "./chooseEnvironments";

type Apps = Pick<Release, "modules" | "units" | "appFlow">;

/** The modules a release's apps deploy with, in config order. */
const appModules = ({ modules, units }: Apps) =>
  modules.filter(
    (module) => deploysApps(module) && units.some((unit) => unit.module === module.name),
  );

/** Each platform's own environment, platform by platform: where a run keeps that platform's secrets. */
export const platformEnvironments = (release: Apps) =>
  providerEnvironments(
    [...new Set(appModules(release).map(({ provider }) => provider))],
    release.appFlow.path,
  );

/** The environment and apps a `<provider>/<environment>` run ships; null for any other name. */
export const onPlatform = (release: Apps, name: string) => {
  const [provider, environment = ""] = name.split("/");
  const modules = appModules(release).filter((module) => module.provider === provider);
  if (modules.length === 0 || !release.appFlow.path.includes(environment)) return null;
  const units = release.units.filter((unit) => modules.some(({ name: on }) => on === unit.module));
  return { environment, units: units.map((unit) => unit.name) };
};
