import type { Requirement, Shell, ToolVersion } from "shiplane/plugin";
import { firstLine, retrying } from "shiplane/plugin";

// Primary and secondary limits both say "rate limit"; 429 is the plain HTTP form.
const RATE_LIMITED = /rate limit|HTTP 429/i;
// Four more tries, waiting twice as long each time.
const RATE_LIMIT_WAITS_MS = [2_000, 4_000, 8_000, 16_000];

/** The gh every adapter driving GitHub runs. */
export const GH_TOOL: ToolVersion = {
  name: "gh",
  version: { command: "gh", args: ["--version"] },
  // `gh release create --verify-tag` came in gh 2.21.0 (its release notes); every other call is older.
  minimum: "2.21.0",
  latest: { url: "https://api.github.com/repos/cli/cli/releases/latest" },
  upgrade: {
    default: { command: "sudo", args: ["apt-get", "install", "--only-upgrade", "gh"] },
    darwin: { command: "brew", args: ["upgrade", "gh"] },
    win32: { command: "winget", args: ["upgrade", "--id", "GitHub.cli"] },
  },
  install: {
    default: { command: "sudo", args: ["apt-get", "install", "gh"] },
    darwin: { command: "brew", args: ["install", "gh"] },
    win32: { command: "winget", args: ["install", "--id", "GitHub.cli"] },
  },
};

/** What every adapter driving gh needs: gh signed in. */
export const GH_REQUIREMENT: Requirement = {
  label: "gh",
  check: { command: "gh", args: ["auth", "status"] },
  fix: { command: "gh", args: ["auth", "login"] },
  // Every GitHub-hosted runner has gh already.
  secrets: ["GH_TOKEN"],
  tools: [GH_TOOL],
};

/** A gh call that failed, with everything gh said: a missing scope is named after the first line. */
export class GhError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
  ) {
    super(message);
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The gh CLI in the repository: `must` throws on a failed call, `json` parses its output. A call
 * GitHub rate limits is retried, waiting twice as long each time.
 */
export const ghCli = ({
  root,
  shell,
  wait,
  token,
}: {
  root: string;
  shell: Shell;
  wait?: (ms: number) => Promise<void>;
  /** Signs each call in with this token, as GH_TOKEN, instead of gh's own sign-in. */
  token?: string | undefined;
}) => {
  const env = token ? { GH_TOKEN: token } : undefined;
  const must = async (args: string[], input?: string) => {
    const result = await retrying({
      run: () => shell.capture("gh", args, { cwd: root, input, ...(env ? { env } : {}) }),
      retryable: ({ status, stderr }) => status !== 0 && RATE_LIMITED.test(stderr),
      delays: RATE_LIMIT_WAITS_MS,
      wait,
    });
    if (result.status === 0) return result.stdout;
    const reason = firstLine(result.stderr);
    throw new GhError(
      `gh ${args.slice(0, 2).join(" ")} exited with ${result.status}${reason ? `: ${reason}` : ""}`,
      result.stderr,
    );
  };
  const json = async (args: string[]): Promise<unknown> => JSON.parse(await must(args));
  return { must, json };
};
