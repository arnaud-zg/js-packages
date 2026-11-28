import type { CatalogEntry } from "shiplane/plugin";
import { z } from "shiplane";
import { adapterEntry } from "shiplane/plugin";

import { gitSourceControl } from "./git-source-control.adapter";

/** What a shiplane.yml names from this plugin: `sourceControl: git`. */
export const catalog: readonly CatalogEntry[] = [
  adapterEntry({
    name: "git",
    port: "sourceControl",
    description: "Branches, commits and tags, through the git CLI",
    options: z.object({
      main: z
        .string()
        .optional()
        .describe(
          "The branch releases start from; origin's default branch, main or master, when absent",
        ),
      format: z
        .array(z.string())
        .optional()
        .describe("Run on the files of a commit before it is made, such as a formatter"),
      retryDelays: z
        .array(z.number())
        .optional()
        .describe("How long to wait before each new try of a push the network dropped, in ms"),
      allowReleaseForcePush: z
        .boolean()
        .optional()
        .describe(
          "Offers, for a release PR that conflicts, to rebuild its branch from main and force-push that one branch; asked and confirmed each time, never with --yes",
        ),
    }),
    make: (options) => gitSourceControl(options),
  }),
];
