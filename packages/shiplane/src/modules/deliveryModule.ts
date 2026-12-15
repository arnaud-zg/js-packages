import type { ReleasePath } from "../domain/releasePath";
import type { DeliveryAdapter } from "../ports/adapter.port";
import type { Delivery } from "../ports/delivery.port";
import type { ReleaseModule } from "./module";

/** What every module takes besides its adapter. */
export interface Named {
  /** What an app's unit file names; the module's kind by default. */
  name?: string;
  /**
   * The steps its units go through, when fewer than the release's `releasePath`: the same names, in
   * the same order, up to the same last one.
   */
  releasePath?: ReleasePath;
}

/** A module following its own path, or the release's when it names none. */
export const following = (
  module: ReleaseModule,
  releasePath: ReleasePath | undefined,
): ReleaseModule => (releasePath === undefined ? module : { ...module, releasePath });

/** The stages every delivery adapter answers: its settings, where a tag lands and its jobs. */
export const deliveryModule = <Port extends Delivery & { capability: string }>(
  kind: string,
  adapter: DeliveryAdapter<Port>,
  name = kind,
): ReleaseModule => ({
  type: "module",
  name,
  kind,
  provider: adapter.name,
  settings: adapter.settings,
  adapters: [adapter],
  capability: adapter.capability,
  decidedBy: adapter.decidedBy,
  typicalMinutes: adapter.typicalMinutes,
  ...(adapter.env ? { env: adapter.env } : {}),
  ...(adapter.tries ? { tries: adapter.tries } : {}),
  removeTry: async (context, input) =>
    (await context.open(adapter).removeTry?.(context, input)) ?? [],
  requirements: (apps) => apps.flatMap((unit) => adapter.requirements?.(unit) ?? []),
  passes: (apps) => apps.flatMap((unit) => adapter.passes?.(unit) ?? []),
  ship: ({ open }, input) => {
    const port = open(adapter);
    return { where: port.describe(input), jobs: port.jobs(input) };
  },
  target: ({ open }, input) => {
    const port = open(adapter);
    return port.target?.(input) ?? { name: port.describe(input), url: null };
  },
});
