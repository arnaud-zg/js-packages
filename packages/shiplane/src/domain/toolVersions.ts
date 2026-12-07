import { compareVersions } from "./versions";

// The first `1.2` or `1.2.3`, with a prerelease, not glued to a word: `eas-cli/14.2.0`, `v0.3.45`.
const VERSION = /(?:^|[^\w.])v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)(?:\+[0-9A-Za-z.-]+)?/;

/** The version a tool prints, without a leading `v` or build metadata; null when none is found. */
export const readToolVersion = (output: string): string | null => VERSION.exec(output)?.[1] ?? null;

/** Where an installed tool stands against its adapter's minimum and its newest release. */
export type ToolState =
  | { kind: "missing" }
  | { kind: "unread" }
  | { kind: "below"; installed: string }
  | { kind: "upgradable"; installed: string; latest: string }
  | { kind: "current"; installed: string };

/**
 * A tool judged from what its version command printed (null when it did not run), the oldest
 * version its adapter supports, and its newest release when one was looked up.
 */
export const judgeTool = ({
  output,
  minimum,
  latest,
}: {
  output: string | null;
  minimum: string;
  latest?: string | null;
}): ToolState => {
  if (output === null) return { kind: "missing" };
  const installed = readToolVersion(output);
  if (installed === null) return { kind: "unread" };
  if (compareVersions(installed, minimum) < 0) return { kind: "below", installed };
  const newest = latest ? readToolVersion(latest) : null;
  if (newest !== null && compareVersions(installed, newest) < 0) {
    return { kind: "upgradable", installed, latest: newest };
  }
  return { kind: "current", installed };
};

/** A command per platform: `default`, and its own for a platform where it differs. */
export type PerPlatform<Run> = { default: Run } & Partial<
  Record<"darwin" | "linux" | "win32", Run>
>;

/** The command for this platform, else the default. */
export const forPlatform = <Run>(commands: PerPlatform<Run>, platform: string): Run =>
  commands[platform as "darwin" | "linux" | "win32"] ?? commands.default;

interface Runnable {
  command: string;
  args: string[];
  cwd?: string;
}

/** Commands of one installer, in one folder, differing only in their last word: one command. */
export const joinCommands = <Run extends Runnable>(commands: readonly Run[]): Run[] => {
  const byInstaller = new Map<string, Run>();
  for (const run of commands) {
    const key = JSON.stringify([run.cwd ?? "", run.command, ...run.args.slice(0, -1)]);
    const joined = byInstaller.get(key);
    byInstaller.set(
      key,
      joined ? { ...joined, args: [...joined.args, ...run.args.slice(-1)] } : run,
    );
  }
  return [...byInstaller.values()];
};
