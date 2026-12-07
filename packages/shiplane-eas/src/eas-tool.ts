import type { ToolVersion } from "shiplane/plugin";

/** The eas-cli an app's own dependencies hold, as this adapter runs it. */
export const easTool = (dir: string): ToolVersion => ({
  name: "eas",
  version: { command: "pnpm", args: ["exec", "eas", "--version"], cwd: dir },
  // `eas update:insights` came in eas-cli 18.8.0 (its CHANGELOG); update rollouts in 11.0.0.
  minimum: "18.8.0",
  latest: { npm: "eas-cli" },
  upgrade: { default: { command: "pnpm", args: ["add", "-D", "eas-cli@latest"], cwd: dir } },
});
