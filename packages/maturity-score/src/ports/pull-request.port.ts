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

/** How often the badges refresh by themselves. */
export type Every = "daily" | "weekly" | "monthly";

/** `maturity-score pr` run on a schedule. */
export interface RoundSchedule {
  /** What is set today: `custom` for one written by hand, left out when there is none. */
  current?: Every | "custom";
  /** Whether each pull request is merged without a review. Left out: there is no such choice. */
  merges?: boolean;
  /**
   * Sets it, and answers what a person reads: what was written, and what is left to do. `merge` is
   * left out when it was not asked.
   */
  set: (every: Every, merge?: boolean) => Promise<string>;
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
  /**
   * What `maturity-score setup` offers to refresh the badges by themselves, for the repository at
   * `remoteUrl`. `undefined`, or left out: this repository cannot, so nothing is asked.
   */
  schedule?: (remoteUrl: string | undefined) => Promise<RoundSchedule | undefined>;
}

/** Builds the pull requests of one repository, such as `githubPullRequests()` from `@maturity-score/github`. */
export type PullRequestsAdapter = (repository: Repository) => PullRequests;
