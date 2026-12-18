import type { PullRequestsAdapter } from "maturity-score/plugin";

/** Opens `maturity-score pr`'s pull request on GitHub, with the `gh` command signed in. */
export const githubPullRequests =
  (): PullRequestsAdapter =>
  ({ run }) => ({
    ready: async () => {
      await run("gh", ["auth", "status"]).catch(() => {
        throw new Error(
          "gh is not ready, so no pull request can be opened: install it from https://cli.github.com, then run `gh auth login`",
        );
      });
    },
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
