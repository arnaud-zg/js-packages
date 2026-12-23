import type { Repository } from "./version-control.port";

/** A pull request to open: `head` merges into `base`. */
export interface PullRequest {
  base: string;
  head: string;
  title: string;
  body: string;
}

/** A round's pull request not merged yet. */
export interface OpenPullRequest {
  /** Its branch. */
  head: string;
  /** Changes what it says and answers its URL. */
  update: (request: Pick<PullRequest, "title" | "body">) => Promise<string>;
}

/** Where `maturity-score pr` opens its pull request, such as GitHub. */
export interface PullRequests {
  /** Throws, saying how to fix it, when no pull request could be opened. Asked before the round plays. */
  ready?: () => Promise<void>;
  /**
   * The open pull request into `base` whose branch `isRound`, from this repository and never a
   * fork: a new round updates it. Left out, each round opens its own.
   */
  findOpen?: (search: {
    base: string;
    isRound: (head: string) => boolean;
  }) => Promise<OpenPullRequest | undefined>;
  /** Opens the pull request and answers its URL. */
  open: (request: PullRequest) => Promise<string>;
}

/** Builds the pull requests of one repository, such as `githubPullRequests()` from `@maturity-score/github`. */
export type PullRequestsAdapter = (repository: Repository) => PullRequests;
