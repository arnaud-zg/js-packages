import type { PullRequestsAdapter } from "maturity-score/plugin";

import type { GitHubOptions } from "./github";

/**
 * Opens `maturity-score pr`'s pull request on GitHub, with the `gh` command. It calls the REST API
 * alone, so it also works where GraphQL is blocked or a proxy holds the token. Without `repo`, `gh`
 * fills `{owner}/{repo}` from GH_REPO, else the remote.
 */
export const githubPullRequests =
  ({ repo = "{owner}/{repo}" }: GitHubOptions = {}): PullRequestsAdapter =>
  ({ run }) => ({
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
  });
