import type { Repository } from "./version-control.port";

/** A pull request to open: `head` merges into `base`. */
export interface PullRequest {
  base: string;
  head: string;
  title: string;
  body: string;
}

/** Where `maturity-score pr` opens its pull request, such as GitHub. */
export interface PullRequests {
  /** Throws, saying how to fix it, when no pull request could be opened. Asked before the round plays. */
  ready?: () => Promise<void>;
  /** Opens the pull request and answers its URL. */
  open: (request: PullRequest) => Promise<string>;
}

/** Builds the pull requests of one repository, such as `githubPullRequests()` from `@maturity-score/github`. */
export type PullRequestsAdapter = (repository: Repository) => PullRequests;
