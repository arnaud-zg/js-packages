import type { Requirement, ToolVersion } from "shiplane/plugin";

/** The changesets CLI the repository's own dependencies hold. */
export const CHANGESET_TOOL: ToolVersion = {
  name: "changeset",
  version: { command: "pnpm", args: ["exec", "changeset", "--version"] },
  // @changesets/cli 2.0.0 brought .changeset/config.json, the config this adapter reads (CHANGELOG).
  minimum: "2.0.0",
  latest: { npm: "@changesets/cli" },
  upgrade: { default: { command: "pnpm", args: ["add", "-Dw", "@changesets/cli@latest"] } },
};

/** The changesets CLI installed in the repository. */
export const CHANGESET_REQUIREMENT: Requirement = {
  label: "changeset",
  check: CHANGESET_TOOL.version,
  tools: [CHANGESET_TOOL],
};
