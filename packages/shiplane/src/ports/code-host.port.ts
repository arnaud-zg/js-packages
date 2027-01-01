import type { RecordDetails, SavedDeploy } from "../domain/deployRecord";
import type { DeployState } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { IssueRef, LinkedPr } from "../domain/issues";
import type { MergeMethod, MergeMethods, OpenPr } from "../domain/releasePr";

/** How a deploy ended. */
export type DeployOutcome = "success" | "failure";

export interface Deploy {
  /** The run title every deploy records: `Deploy <tag> to <environment>`. */
  title: string;
  state: DeployState;
  /** The record itself, when the code host keeps one; a workflow run has none. */
  saved?: SavedDeploy;
}

/** A pull request that is over. */
export interface EndedPr {
  how: "merged" | "closed";
  /** When, as an ISO date. */
  at: string;
  /** The branch it was merged into, where the host says. */
  into?: string;
  /** The commit its merge made there, where the host says. */
  commit?: string;
}

/** A comment's text, or what writes it from the one it replaces (null when there is none). */
export type CommentBody = string | ((previous: string | null) => string);

/** Where pull requests, comments, release notes and deploy records live. */
export interface CodeHostPort {
  /** What a person calls this host, such as `GitHub`; `the code host` when unset. */
  readonly label?: string;
  /** The command that closes a pull request, as a person would type it. */
  closeLine?: (pr: OpenPr) => string;
  /** The command that checks a pull request's branch out, as a person would type it. */
  checkoutLine?: (pr: OpenPr) => string;
  /** Open pull requests whose branch starts with the prefix, oldest first. */
  openPrsFrom: (branchPrefix: string) => Promise<OpenPr[]>;
  createPr: (pr: {
    base: string;
    head: string;
    title: string;
    body: string;
    /** Labels the PR carries, each made first when the host lacks it; none when absent. */
    labels?: readonly string[];
  }) => Promise<OpenPr>;
  /**
   * What a person does so a CI run of this workflow, given as its text, may open a pull request;
   * null when it may already. Throws when it cannot read that; a host with nothing to allow omits it.
   */
  toLetRunsOpenPrs?: (workflow: string) => Promise<string | null>;
  prState: (pr: OpenPr) => Promise<"OPEN" | "MERGED" | "CLOSED">;
  /** True once the host cannot merge the pull request cleanly; a host that cannot tell omits it. */
  conflicts?: (pr: OpenPr) => Promise<boolean>;
  closePr: (pr: OpenPr, comment: string) => Promise<void>;
  mergeMethods: () => Promise<MergeMethods>;
  merge: (pr: OpenPr, method: MergeMethod) => Promise<void>;
  /** Merges with nobody watching: null once the host takes it, or its reason to refuse for now. */
  mergeUnattended: (pr: OpenPr, method: MergeMethod) => Promise<string | null>;
  showDiff: (pr: OpenPr) => Promise<void>;
  openInBrowser: (pr: OpenPr) => Promise<void>;
  /** Tags that already have release notes. */
  releasedTags: () => Promise<Set<string>>;
  /** Publishes a tag's notes; with the tag before it, they end on a link comparing the two. */
  createRelease: (tag: string, notes: string, latest: boolean, previous?: string) => Promise<void>;
  /**
   * The latest deploys recorded at each destination, newest first across all of them. Throws when it
   * cannot read them.
   */
  deployments: (destinations: readonly Environment[]) => Promise<Deploy[]>;
  /**
   * Opens a deploy record of `ref` at a destination, in progress, and returns its id. `logUrl` links
   * the run doing it, when one does. `details` say what shipped, for the next run to read back.
   */
  startDeployment: (deploy: {
    ref: string;
    destination: Environment;
    logUrl?: string;
    details?: RecordDetails;
  }) => Promise<string>;
  /** Links an open record to the run that took it over, such as the CI run it was dispatched to. */
  resumeDeployment: (deploy: { id: string; logUrl?: string }) => Promise<void>;
  /**
   * Closes a deploy record `startDeployment` opened, as it went. `description` says why, where the
   * host shows it, such as "Refused on npm". `url` is where to open what shipped. With `awaits`, the
   * upload went fine and a person still has to do that: the host shows a success, and `deployments`
   * still reads it in progress until it is finished again without `awaits`.
   */
  finishDeployment: (deploy: {
    id: string;
    outcome: DeployOutcome;
    logUrl?: string;
    description?: string;
    url?: string;
    awaits?: string;
  }) => Promise<void>;
  /** Each pull request's body and the issues it closes, in the order asked, read in one go. */
  pullRequests: (numbers: readonly number[]) => Promise<LinkedPr[]>;
  /** The recent comments of each issue or pull request, in the order asked, read in one go. */
  comments: (on: readonly IssueRef[]) => Promise<string[][]>;
  /** Posts a comment on an issue or a pull request, paced so a burst stays under the host's limits. */
  comment: (on: IssueRef, body: string) => Promise<void>;
  /** The open pull request whose head is this branch, or null when it has none. */
  prForBranch: (branch: string) => Promise<OpenPr | null>;
  /** How the branch's last pull request ended, or null while it is open or it never had one. */
  endedPr?: (branch: string) => Promise<EndedPr | null>;
  /**
   * Edits the pull request's comment holding `marker`, or posts `body` when none does. A function
   * body is given that comment's text, or null, to write what it keeps of it.
   */
  upsertComment: (comment: {
    on: Pick<OpenPr, "number" | "url">;
    marker: string;
    body: CommentBody;
  }) => Promise<void>;
}
