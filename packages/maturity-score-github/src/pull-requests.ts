import type { PullRequestsAdapter } from "maturity-score/plugin";

/** Opens `maturity-score pr`'s pull request on GitHub, with the `gh` command signed in. */
export const githubPullRequests =
  (): PullRequestsAdapter =>
  ({ run }) => ({
    open: async ({ base, head, title, body }) =>
      (
        await run("gh", [
          "pr",
          "create",
          "--base",
          base,
          "--head",
          head,
          "--title",
          title,
          "--body",
          body,
        ])
      ).trim(),
  });
