import type { DeliveryAdapter } from "../../ports/adapter.port";
import type { PackageRegistryPort } from "../../ports/package-registry.port";
import type { Named } from "../deliveryModule";
import type { ReleaseModule } from "../module";
import { deliveryModule, following } from "../deliveryModule";

/** A package others install: its registry, not deploy records, knows what is out. */
export const publishedPackage = ({
  name,
  releasePath,
  packageRegistry,
}: Named & { packageRegistry: DeliveryAdapter<PackageRegistryPort> }): ReleaseModule => ({
  ...following(deliveryModule("published-package", packageRegistry, name), releasePath),
  decide: (context, input) => context.open(packageRegistry).decide(context, input),
  live: (context, input) => context.open(packageRegistry).live(context, input),
  progress: async (context, input) => {
    const registry = context.open(packageRegistry);
    if (registry.progress) return registry.progress(context, input);
    return (await registry.live(context, input)) ? "deployed" : "failed";
  },
  publishedName: (context, input) =>
    context.open(packageRegistry).publishedName?.(input) ?? input.unit.packageName,
  page: (context, input) => context.open(packageRegistry).page?.(input),
  publishedVersions: async (context, input) => {
    const registry = context.open(packageRegistry);
    if (!registry.publishedVersions) {
      throw new Error(
        `the ${packageRegistry.name} registry cannot list its versions: it can only publish the last step`,
      );
    }
    return registry.publishedVersions(context, input);
  },
  // Each branch has its own tag, and a version stays installable by its number without it.
  tries: "own",
  removeTry: (context, input) =>
    Promise.resolve(
      input.distTag === undefined
        ? []
        : (context.open(packageRegistry).untagJob?.(input, input.distTag).local ?? []),
    ),
});
