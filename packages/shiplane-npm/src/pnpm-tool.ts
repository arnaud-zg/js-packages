import type { ToolVersion } from "shiplane/plugin";

/** The pnpm that packs and publishes. */
export const PNPM_TOOL: ToolVersion = {
  name: "pnpm",
  version: { command: "pnpm", args: ["--version"] },
  // The oldest major pnpm still maintains; `pack --out` and `publish --no-git-checks` work there.
  minimum: "9.0.0",
  latest: { npm: "pnpm" },
  upgrade: { default: { command: "npm", args: ["install", "--global", "pnpm@latest"] } },
};
