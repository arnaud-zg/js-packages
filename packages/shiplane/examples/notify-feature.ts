import type { Feature } from "shiplane";
import { featureEntry, z } from "shiplane/plugin";

export const notifyFeature = ({ on }: { on: readonly string[] }): Feature => ({
  type: "feature",
  name: "notify",
  adapters: [],
  // Read once the config loads: a step releasePath does not have stops every command.
  check: ({ environments }) => {
    const unknown = on.find((name) => !environments.includes(name));
    return unknown === undefined
      ? null
      : `notify names ${unknown}: the release ships to ${environments.join(", ")}`;
  },
  afterShip: (_context, shipped) =>
    Promise.resolve(
      shipped
        .filter(({ environment }) => on.includes(environment))
        .map(({ tag, environment }) => ({
          label: `Post ${tag} on ${environment}`,
          run: () => Promise.resolve(),
        })),
    ),
});

export const catalog = [
  featureEntry({
    name: "notify",
    description: "Posts a line once a version reaches the environments it names",
    options: z.object({ on: z.array(z.string()).describe("The environments that post") }),
    slots: {},
    make: notifyFeature,
  }),
];
