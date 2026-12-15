import type { ReleaseModule } from "../modules/module";
import type { Release } from "./config/loadRelease";
import { destinationOf, destinationsOf } from "../domain/deploys";
import { TRY } from "../domain/releasePath";
import { deploysApps } from "./chooseEnvironments";
import { tryValues } from "./config/optionsFor";
import { unitFlow } from "./targets";

type Shipping = Pick<Release, "modules" | "units" | "appFlow" | "stepped">;

/** Whether a module ships anywhere: with `releasePath` packages go through its steps as apps do. */
const ships = (release: Shipping, module: ReleaseModule) =>
  release.stepped ? !module.releaseOnly : deploysApps(module);

/** The modules a release's units ship with, in config order. */
const shippingModules = (release: Shipping) =>
  release.modules.filter(
    (module) => ships(release, module) && release.units.some((unit) => unit.module === module.name),
  );

const pathOf = (release: Shipping, module: ReleaseModule) =>
  unitFlow({ release }, { module: module.name }).path;

/** The release's destinations, platform by platform: where a run keeps that platform's secrets. */
export const destinations = (release: Shipping) => [
  ...new Set(
    shippingModules(release).flatMap((module) =>
      destinationsOf([module.provider], pathOf(release, module)),
    ),
  ),
];

/** Whether a branch can be tried on a module's platform, here or at a place its units name. */
const tries = (release: Shipping, module: ReleaseModule) =>
  module.tries !== undefined ||
  (!module.decidedBy &&
    release.units
      .filter((unit) => unit.module === module.name)
      .some((unit) => {
        const { named, missing } = tryValues(unit.options, pathOf(release, module));
        return named.length > 0 && missing.length === 0;
      }));

/** Where a run can try a branch, platform by platform: none before `releasePath`. */
export const tryDestinations = (release: Shipping) =>
  release.stepped
    ? [
        ...new Set(
          shippingModules(release)
            .filter((module) => tries(release, module))
            .map(({ provider }) => destinationOf(provider, TRY)),
        ),
      ]
    : [];

/** The environment and units a run at a destination ships; null for any name that is no destination. */
export const atDestination = (release: Shipping, name: string) => {
  const [provider, environment = ""] = name.split("/");
  const modules = shippingModules(release).filter(
    (module) =>
      module.provider === provider &&
      (environment === TRY || pathOf(release, module).includes(environment)),
  );
  if (modules.length === 0) return null;
  const units = release.units.filter((unit) => modules.some(({ name: on }) => on === unit.module));
  return { environment, units: units.map((unit) => unit.name) };
};
