import type { ToolVersion } from "shiplane/plugin";

/** The git this adapter runs. */
export const GIT_TOOL: ToolVersion = {
  name: "git",
  version: { command: "git", args: ["--version"] },
  // `git switch` came in Git 2.23.0 (its release notes); every other command used is older.
  minimum: "2.23.0",
  upgrade: {
    default: { command: "sudo", args: ["apt-get", "install", "--only-upgrade", "git"] },
    darwin: { command: "brew", args: ["upgrade", "git"] },
    win32: { command: "winget", args: ["upgrade", "--id", "Git.Git"] },
  },
  install: {
    default: { command: "sudo", args: ["apt-get", "install", "git"] },
    darwin: { command: "brew", args: ["install", "git"] },
    win32: { command: "winget", args: ["install", "--id", "Git.Git"] },
  },
};
