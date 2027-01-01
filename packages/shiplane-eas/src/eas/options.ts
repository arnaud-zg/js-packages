import type { JobInput, Resolved } from "shiplane/plugin";
import { perEnv, z } from "shiplane/plugin";

import { RolloutSchema } from "./rollout";

export const EasOptions = z.object({
  versionFile: z.string().default("app-version.json").describe("Each environment's binary version"),
  update: perEnv(z.string()).describe(
    "The package script that publishes an update, per environment",
  ),
  url: perEnv(z.string())
    .optional()
    .describe("Where to open it, such as its expo.dev, TestFlight or store page"),
  rollout: RolloutSchema.describe("What an update must show before it reaches more people"),
});

export type Options = Resolved<z.output<typeof EasOptions>>;

/** One tag of the app on one environment, with its settings for that environment. */
export type EasInput = JobInput<Options>;
