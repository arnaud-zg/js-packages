import type { DeliveryAdapter } from "../../ports/adapter.port";
import type { MobileDistributionPort } from "../../ports/mobile-distribution.port";
import type { Named } from "../deliveryModule";
import type { ReleaseModule } from "../module";
import { deliveryModule, following } from "../deliveryModule";

/**
 * A mobile app: its distribution decides between a store build and an over-the-air update, adds to
 * the release PR, and says how a version does before it is promoted.
 */
export const mobileApp = ({
  name,
  releasePath,
  mobileDistribution,
}: Named & { mobileDistribution: DeliveryAdapter<MobileDistributionPort> }): ReleaseModule => ({
  ...following(deliveryModule("mobile-app", mobileDistribution, name), releasePath),
  versionFiles: (unit, units, open) => open(mobileDistribution).versionFiles?.(unit, units) ?? [],
  version: async (context, input) =>
    (await context.open(mobileDistribution).beforeVersion?.(context, input)) ?? {
      added: [],
      writes: [],
      summary: [],
      onMerge: "",
    },
  decide: (context, input) => context.open(mobileDistribution).decide(context, input),
  // A platform that cannot tell keeps the unit greyed, as before.
  live: async (context, input) =>
    (await context.open(mobileDistribution).live?.(context, input)) ?? true,
  progress: async (context, input) => {
    const port = context.open(mobileDistribution);
    if (port.progress) return port.progress(context, input);
    return (await port.live?.(context, input)) ? "deployed" : "failed";
  },
  health: async (context, input) =>
    (await context.open(mobileDistribution).health?.(context, input)) ?? null,
  inspect: async (context, input) => context.open(mobileDistribution).inspect?.(context, input),
});
