import type { ToolVersion } from "shiplane/plugin";

/** The flyctl this adapter runs. */
export const FLYCTL_TOOL: ToolVersion = {
  name: "flyctl",
  version: { command: "flyctl", args: ["version"] },
  // 0.1.0 (2023) opened the 0.1 line; deploy --remote-only --build-secret, secrets list --json and
  // auth whoami all came before it (flyctl release notes).
  minimum: "0.1.0",
  latest: { url: "https://api.github.com/repos/superfly/flyctl/releases/latest" },
  // flyctl upgrades itself, through Homebrew when Homebrew installed it.
  upgrade: { default: { command: "flyctl", args: ["version", "upgrade"] } },
  install: {
    default: { command: "sh", args: ["-c", "curl -fsSL https://fly.io/install.sh | sh"] },
    darwin: { command: "brew", args: ["install", "flyctl"] },
    win32: { command: "pwsh", args: ["-Command", "iwr https://fly.io/install.ps1 -useb | iex"] },
  },
};
