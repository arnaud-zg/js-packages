import type { PullRequestsAdapter } from "maturity-score/plugin";

import type { GitHubOptions } from "./github";
import { repoOf } from "./github";
import { workflowSchedule } from "./schedule";

/**
 * Opens `maturity-score pr`'s pull request on GitHub, with the `gh` command. It calls the REST API
 * alone, so it also works where GraphQL is blocked or a proxy holds the token. Without `repo`, `gh`
 * fills `{owner}/{repo}` from GH_REPO, else the remote.
 */
export const githubPullRequests =
  ({ repo: named }: GitHubOptions = {}): PullRequestsAdapter =>
  ({ cwd, run }) => {
    const repo = named ?? "{owner}/{repo}";
    return {
      schedule: async (remoteUrl) => {
        const found = named ?? repoOf(remoteUrl ?? "");
        return found === undefined ? undefined : workflowSchedule(cwd, found);
      },
      findOpen: async ({ base, isRound }) => {
        const query = `state=open&per_page=100&base=${encodeURIComponent(base)}`;
        const open = await run("gh", [
          "api",
          "--paginate",
          `repos/${repo}/pulls?${query}`,
          "--jq",
          // Anyone can name a fork's branch like a round's: only this repository's own count.
          '.[] | select(.head.repo.full_name == .base.repo.full_name) | "\\(.number) \\(.head.ref)"',
        ]);
        const [number, head] =
          open
            .split("\n")
            .map((line) => line.trim().split(" "))
            .find(([, ref]) => ref !== undefined && isRound(ref)) ?? [];
        if (number === undefined || head === undefined) return undefined;
        return {
          head,
          update: async ({ title, body }) => {
            const url = await run("gh", [
              "api",
              "--method",
              "PATCH",
              `repos/${repo}/pulls/${number}`,
              "--raw-field",
              `title=${title}`,
              "--raw-field",
              `body=${body}`,
              "--jq",
              ".html_url",
            ]);
            return url.trim();
          },
        };
      },
      ready: async () => {
        await run("gh", ["api", `repos/${repo}`, "--jq", ".full_name"]).catch(() => {
          throw new Error(
            "gh cannot read this repository, so no pull request can be opened: install it from https://cli.github.com, then run `gh auth login`. If the remote is not on github.com, set `repo` in githubPullRequests({ repo })",
          );
        });
      },
      open: async ({ base, head, title, body }) => {
        const fields = Object.entries({ base, head, title, body }).flatMap(([name, value]) => [
          "--raw-field",
          `${name}=${value}`,
        ]);
        const url = await run("gh", [
          "api",
          "--method",
          "POST",
          `repos/${repo}/pulls`,
          ...fields,
          "--jq",
          ".html_url",
        ]);
        return url.trim();
      },
    };
  };
