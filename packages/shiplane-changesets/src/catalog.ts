import type { CatalogEntry } from "shiplane/plugin";
import { z } from "shiplane";
import { adapterEntry } from "shiplane/plugin";

import { changesetsVersioning } from "./changesets-versioning.adapter";
import { commitsVersioning } from "./commits-versioning.adapter";
import { headings, lines, presets } from "./thanks";

type HeadingsName = keyof typeof headings;

/** A template, or the name of a ready-made one, such as whatsChanged. */
const template = (named: Readonly<Record<string, string>>) => {
  const byName = new Map(Object.entries(named));
  return z
    .string()
    .transform((value) => byName.get(value) ?? value)
    .optional();
};

/** Both take the same options: commits only write the changesets that changesets then versions. */
const Options = {
  version: z
    .union([z.array(z.string()).min(1), z.array(z.array(z.string()).min(1)).min(1)])
    .optional()
    .describe(
      "What versions the repository: one command, or a list of commands run in order that stops at the first failure. Unset: changeset version",
    ),
  line: template(lines).describe(
    `A template for each change's line, with {summary}, {authors} and {pr}; or a ready-made one: ${Object.keys(lines).join(", ")}`,
  ),
  thanks: template(presets).describe(
    `A template for the section that thanks contributors once, with {changes}, {contributors}, {list} and {avatars}; or a ready-made one: ${Object.keys(presets).join(", ")}`,
  ),
  headings: z
    .union([
      z
        .enum(Object.keys(headings) as [HeadingsName, ...HeadingsName[]])
        .transform((name) => headings[name]),
      z.object({
        major: z.string().optional(),
        minor: z.string().optional(),
        patch: z.string().optional(),
      }),
    ])
    .optional()
    .describe(
      `What each bump's section is called: a ready-made set (${Object.keys(headings).join(", ")}), or { major, minor, patch }. Unset: changesets' Minor Changes`,
    ),
};

/** What a shiplane.yml names from this plugin: `versioning: changesets` or `versioning: commits`. */
export const catalog: readonly CatalogEntry[] = [
  adapterEntry({
    name: "changesets",
    port: "versioning",
    description: "Versions from the changesets in .changeset/, written with each change",
    options: z.object(Options),
    make: (options) => changesetsVersioning(options),
  }),
  adapterEntry({
    name: "commits",
    port: "versioning",
    description: "Versions from conventional commit titles, with no changeset to write",
    options: z.object(Options),
    make: (options) => commitsVersioning(options),
  }),
];
