import type { RecordDetails, SavedDeploy } from "../../../domain/deployRecord";
import type { Environment } from "../../../domain/environment";
import type { IssueRef, LinkedPr } from "../../../domain/issues";
import type { MergeMethod, MergeMethods, OpenPr } from "../../../domain/releasePr";
import type { ServiceAdapter } from "../../../ports/adapter.port";
import type {
  CodeHostPort,
  CommentBody,
  Deploy,
  DeployOutcome,
  EndedPr,
} from "../../../ports/code-host.port";
import { stateOf } from "../../../domain/deployRecord";
import { issueName } from "../../../domain/issues";

interface HostState {
  openPrs: { branch: string; pr: OpenPr }[];
  /** States a pull request goes through, one per poll; the last one stays. */
  prStates: Record<number, ("OPEN" | "MERGED" | "CLOSED")[]>;
  /** The merge methods the repository allows, and the one its pull request page preselects. */
  merges: MergeMethods;
  releasedTags: string[];
  deployments: Deploy[];
  nextPrNumber: number;
  /** Merged pull requests by number, as a release reads their linked issues. */
  pullRequests: Record<number, LinkedPr>;
  /** `owner/name#123` → the text of its comments. */
  comments: Record<string, string[]>;
  /** Pull requests the host can no longer merge cleanly. */
  conflicting: number[];
  /** Whether a pull request conflicts, one per check; the last one stays. Wins over `conflicting`. */
  conflictChecks: Record<number, boolean[]>;
  /** How the last pull request of a branch ended, by branch. */
  endedPrs: Record<string, EndedPr>;
  /** What a person does to let a run open pull requests: null when it may, an error when unread. */
  toLetRunsOpenPrs: string | null | Error;
}

export type HostEvent =
  | {
      type: "pr";
      pr: OpenPr;
      base: string;
      head: string;
      title: string;
      body: string;
      labels?: readonly string[];
    }
  | { type: "merge"; pr: OpenPr; method: MergeMethod }
  | { type: "close"; pr: OpenPr; comment: string }
  | { type: "release"; tag: string; notes: string; latest: boolean; previous?: string }
  | {
      type: "record" | "record-failure";
      ref: string;
      destination: Environment;
      logUrl?: string;
      description?: string;
      url?: string;
      awaits?: string;
    }
  | { type: "comment"; issue: string; body: string }
  | { type: "upsert-comment"; issue: string; body: string; edited: boolean };

/** A pull request in this repository as an issue, by the repository its URL names. */
const issueOf = ({ url, number }: Pick<OpenPr, "number" | "url">): IssueRef => ({
  repository: new URL(url).pathname.split("/").slice(1, 3).join("/"),
  number,
});

/** A code host held in memory: seed its pull requests and deploys, read back what it received. */
export class CodeHostFake implements CodeHostPort {
  readonly label = "Fake Host";
  closeLine = (pr: OpenPr) => `fake-host close ${pr.number}`;
  checkoutLine = (pr: OpenPr) => `fake-host checkout ${pr.number}`;

  private state: HostState = {
    openPrs: [],
    prStates: {},
    merges: { allowed: ["--squash", "--merge", "--rebase"], preselected: "--squash" },
    releasedTags: [],
    deployments: [],
    nextPrNumber: 1800,
    pullRequests: {},
    comments: {},
    conflicting: [],
    conflictChecks: {},
    endedPrs: {},
    toLetRunsOpenPrs: null,
  };

  readonly received: HostEvent[] = [];
  /** Each pull request number, once per state check. */
  readonly polled: number[] = [];
  /** Each batched read of pull requests or comments, in order. */
  readonly reads: ("pull-requests" | "comments")[] = [];

  seed(state: Partial<HostState>) {
    this.state = { ...this.state, ...state };
    return this;
  }

  openPrsFrom = (branchPrefix: string) =>
    Promise.resolve(
      this.state.openPrs
        .filter(({ branch }) => branch.startsWith(branchPrefix))
        .map(({ pr }) => pr),
    );

  /** Each workflow it was asked about, as text. */
  readonly askedAbout: string[] = [];
  toLetRunsOpenPrs = (workflow: string) => {
    this.askedAbout.push(workflow);
    const answer = this.state.toLetRunsOpenPrs;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };

  private createError: Error | null = null;

  /** Every pull request open throws `error`. */
  failCreate(error: Error) {
    this.createError = error;
    return this;
  }

  createPr = (pr: {
    base: string;
    head: string;
    title: string;
    body: string;
    labels?: readonly string[];
  }) => {
    if (this.createError) return Promise.reject(this.createError);
    const number = this.state.nextPrNumber++;
    const created = {
      number,
      url: `https://host.test/acme/repo/pull/${number}`,
      head: `sha-${number}`,
    };
    this.received.push({ type: "pr", pr: created, ...pr });
    this.state.openPrs.push({ branch: pr.head, pr: created });
    return Promise.resolve(created);
  };

  private closeError: Error | null = null;

  /** Every pull request close throws `error`. */
  failClose(error: Error) {
    this.closeError = error;
    return this;
  }

  closePr = (pr: OpenPr, comment: string) => {
    if (this.closeError) return Promise.reject(this.closeError);
    this.received.push({ type: "close", pr, comment });
    this.state.openPrs = this.state.openPrs.filter((open) => open.pr.number !== pr.number);
    this.state.prStates[pr.number] = ["CLOSED"];
    return Promise.resolve();
  };

  prState = (pr: OpenPr) => {
    this.polled.push(pr.number);
    const states = this.state.prStates[pr.number] ?? ["OPEN"];
    const [state = "OPEN", ...rest] = states;
    if (rest.length > 0) this.state.prStates[pr.number] = rest;
    return Promise.resolve(state);
  };

  conflicts = (pr: OpenPr) => {
    const checks = this.state.conflictChecks[pr.number];
    if (!checks) return Promise.resolve(this.state.conflicting.includes(pr.number));
    const [now = false, ...rest] = checks;
    if (rest.length > 0) this.state.conflictChecks[pr.number] = rest;
    return Promise.resolve(now);
  };

  mergeMethods = () => Promise.resolve(this.state.merges);

  merge = (pr: OpenPr, method: MergeMethod) => {
    this.received.push({ type: "merge", pr, method });
    this.state.prStates[pr.number] = ["MERGED"];
    return Promise.resolve();
  };

  private refusals: string[] = [];

  /** Refuses the next unattended merges, one for each reason, then takes them. */
  refuseMerge(...reasons: string[]) {
    this.refusals = reasons;
    return this;
  }

  mergeUnattended = async (pr: OpenPr, method: MergeMethod) => {
    const refusal = this.refusals.shift();
    if (refusal !== undefined) return refusal;
    await this.merge(pr, method);
    return null;
  };

  showDiff = () => Promise.resolve();
  openInBrowser = () => Promise.resolve();
  releasedTags = () => Promise.resolve(new Set(this.state.releasedTags));

  private releaseError: Error | null = null;

  /** Every release notes publish throws `error`. */
  failRelease(error: Error) {
    this.releaseError = error;
    return this;
  }

  createRelease = (tag: string, notes: string, latest: boolean, previous?: string) => {
    if (this.releaseError) return Promise.reject(this.releaseError);
    this.received.push({ type: "release", tag, notes, latest, ...(previous ? { previous } : {}) });
    this.state.releasedTags.push(tag);
    return Promise.resolve();
  };

  private readError: Error | null = null;

  /** Every read of the deploys throws `error`. */
  failDeployments(error: Error) {
    this.readError = error;
    return this;
  }

  /** Newest first, as a host lists them; every one of them, whatever the destinations asked. */
  deployments = () =>
    this.readError
      ? Promise.reject(this.readError)
      : Promise.resolve([...this.state.deployments].reverse());

  private recordError: Error | null = null;

  /** Every deploy record throws `error`. */
  failRecord(error: Error) {
    this.recordError = error;
    return this;
  }

  /** Every deploy record opened, by id, as the host keeps it. */
  readonly records = new Map<string, SavedDeploy>();

  /** Seeds a record as an earlier run left it: in progress unless `status` says otherwise. */
  leave({
    ref,
    destination,
    details = null,
    ...rest
  }: Pick<SavedDeploy, "ref" | "destination"> & Partial<SavedDeploy>) {
    const saved: SavedDeploy = {
      id: `deploy-${this.records.size + 1}`,
      ref,
      destination,
      commit: "head",
      status: "in-progress",
      at: "2026-10-12T08:50:00Z",
      details,
      ...rest,
    };
    const deploy: Deploy = {
      title: `Deploy ${ref} to ${destination}`,
      get state() {
        return stateOf(saved.status);
      },
      saved,
    };
    this.records.set(saved.id, saved);
    this.state.deployments.push(deploy);
    return saved.id;
  }

  startDeployment = ({
    ref,
    destination,
    logUrl,
    details,
  }: {
    ref: string;
    destination: Environment;
    logUrl?: string;
    details?: RecordDetails;
  }) => {
    if (this.recordError) return Promise.reject(this.recordError);
    return Promise.resolve(
      this.leave({
        ref,
        destination,
        ...(logUrl ? { logUrl } : {}),
        ...(details ? { details } : {}),
      }),
    );
  };

  resumeDeployment = ({ id, logUrl }: { id: string; logUrl?: string }) => {
    const saved = this.records.get(id);
    if (!saved) return Promise.reject(new Error(`no deploy record ${id}`));
    if (logUrl) saved.logUrl = logUrl;
    return Promise.resolve();
  };

  /**
   * A success is received as `record`, a failure as `record-failure`; the rest only
   * when given. One that `awaits` a person stays in progress, as read back.
   */
  finishDeployment = ({
    id,
    outcome,
    logUrl,
    description,
    url,
    awaits,
  }: Parameters<CodeHostPort["finishDeployment"]>[0]) => {
    const saved = this.records.get(id);
    if (!saved) return Promise.reject(new Error(`no deploy record ${id}`));
    const { ref, destination } = saved;
    if (!awaits) saved.status = outcome === "success" ? "success" : "failed";
    this.received.push({
      type: outcome === "success" ? "record" : "record-failure",
      ref,
      destination,
      ...(logUrl ? { logUrl } : {}),
      ...(description ? { description } : {}),
      ...(url ? { url } : {}),
      ...(awaits ? { awaits } : {}),
    });
    return Promise.resolve();
  };

  pullRequests = (numbers: readonly number[]) => {
    this.reads.push("pull-requests");
    const missing = numbers.find((number) => !this.state.pullRequests[number]);
    if (missing !== undefined) return Promise.reject(new Error(`no pull request #${missing}`));
    return Promise.resolve(numbers.flatMap((number) => this.state.pullRequests[number] ?? []));
  };

  comments = (on: readonly IssueRef[]) => {
    this.reads.push("comments");
    return Promise.resolve(on.map((ref) => this.state.comments[issueName(ref)] ?? []));
  };

  private commentError: Error | null = null;

  /** Every comment throws `error`. */
  failComment(error: Error) {
    this.commentError = error;
    return this;
  }

  comment = (on: IssueRef, body: string) => {
    if (this.commentError) return Promise.reject(this.commentError);
    this.received.push({ type: "comment", issue: issueName(on), body });
    this.state.comments[issueName(on)] = [...(this.state.comments[issueName(on)] ?? []), body];
    return Promise.resolve();
  };

  prForBranch = (branch: string) =>
    Promise.resolve(this.state.openPrs.find((open) => open.branch === branch)?.pr ?? null);

  endedPr = (branch: string) => Promise.resolve(this.state.endedPrs[branch] ?? null);

  upsertComment = ({
    on,
    marker,
    body: write,
  }: {
    on: Pick<OpenPr, "number" | "url">;
    marker: string;
    body: CommentBody;
  }) => {
    if (this.commentError) return Promise.reject(this.commentError);
    const issue = issueName(issueOf(on));
    const bodies = this.state.comments[issue] ?? [];
    const previous = bodies.find((text) => text.includes(marker)) ?? null;
    const edited = previous !== null;
    const body = typeof write === "function" ? write(previous) : write;
    this.received.push({ type: "upsert-comment", issue, body, edited });
    this.state.comments[issue] = edited
      ? bodies.map((text) => (text.includes(marker) ? body : text))
      : [...bodies, body];
    return Promise.resolve();
  };
}

/** The Fake as a config holds an adapter; `.fake` is what a test seeds and reads. */
export const codeHostFake = (
  fake = new CodeHostFake(),
): ServiceAdapter<CodeHostPort> & { fake: CodeHostFake } => ({
  name: "fake",
  create: () => fake,
  fake,
});
