import type {
  AfterShipContext,
  CodeHostPort,
  Environment,
  Feature,
  FollowUp,
  IssueRef,
  ServiceAdapter,
  Shipped,
  SourceControlPort,
} from "shiplane/plugin";
import { issueName, previousOnStep, previousTag } from "shiplane/plugin";

import type { CommentTemplate, Release } from "./issues";
import { pullRequestNumbers, relatedIssues, releaseComment, releaseMarker } from "./issues";
import { TEST_VERSIONS_MARKER, testVersionsComment } from "./test-versions-comment";

export interface ReleaseCommentsOptions {
  /** Where the pull requests and issues live, and where the comments go. */
  codeHost: ServiceAdapter<CodeHostPort>;
  /** Where the tags are, to find the version a ship follows. */
  sourceControl: ServiceAdapter<SourceControlPort>;
  /** The apps whose ships comment; every app when absent. */
  apps?: string[];
  /**
   * The comment's text, such as `releaseCommentPresets.standard` or your own `{ pr, issue }`.
   * Unset: the one-line comment shiplane has always posted.
   */
  comment?: CommentTemplate;
  /**
   * The steps of `releasePath` whose releases post comments: these and no other.
   * Unset, only the last step does, where users are.
   *
   * - Each pull request gets one comment for all its test versions, with a row per step and the first
   *   version there that holds it. GitHub notifies its followers when it is posted, not when a later
   *   step edits it. The release then gets a comment of its own, in the text `comment` picks.
   * - The next test version on a step only comments on the pull requests merged since.
   * - A step before the last also gets a row there when it runs a version on its way to users.
   * - Issues only hear at the last step, when it is named: before it, their fix is not out yet.
   * - Leaving out the last step silences it too.
   */
  commentOnReleasesTo?: Environment[];
}

interface Target {
  about: IssueRef;
  environment: Environment;
  kind: "pr" | "issue";
  releases: (Release & { refs: IssueRef[] })[];
}

const targetsOf = (
  linked: ReadonlyMap<number, { pr: IssueRef; issues: IssueRef[] }>,
  reached: readonly { shipped: Shipped; numbers: number[] }[],
) => {
  const prs = new Map<string, Target>();
  const issues = new Map<string, Target>();
  const add = (
    into: Map<string, Target>,
    kind: Target["kind"],
    about: IssueRef,
    { unit, tag, environment, name, page, commit }: Shipped,
    refs: IssueRef[],
    source: IssueRef,
  ) => {
    const key = `${environment} ${issueName(about)}`;
    const target = into.get(key) ?? { about, environment, kind, releases: [] };
    const release = target.releases.find((entry) => entry.tag === tag);
    if (release) release.refs.push(...refs);
    else {
      target.releases.push({
        unit: unit.name,
        version: unit.version,
        tag,
        ...(name ? { name } : {}),
        ...(page ? { page } : {}),
        ...(commit === undefined ? {} : { test: true }),
        repository: source.repository,
        refs: [...refs],
      });
    }
    into.set(key, target);
  };
  for (const { shipped, numbers } of reached) {
    for (const number of numbers) {
      const entry = linked.get(number);
      if (!entry) continue;
      add(prs, "pr", entry.pr, shipped, entry.issues, entry.pr);
      // A test version's changes are not out yet: its issues hear once users have them.
      if (shipped.commit !== undefined) continue;
      for (const issue of entry.issues) add(issues, "issue", issue, shipped, [entry.pr], entry.pr);
    }
  }
  const sorted = [...prs.values()].sort((left, right) => left.about.number - right.about.number);
  return [...sorted, ...issues.values()];
};

const uniqueRefs = (refs: readonly IssueRef[]) => {
  const seen = new Map(refs.map((ref) => [issueName(ref), ref]));
  return [...seen.values()];
};

const followUpsOf = async (
  codeHost: CodeHostPort,
  context: AfterShipContext,
  tags: ReadonlySet<string>,
  picked: readonly Shipped[],
  comment: CommentTemplate | undefined,
): Promise<FollowUp[]> => {
  const reached = await Promise.all(
    picked.map(async (shipped) => {
      const { unit, tag, commit, since } = shipped;
      const previous = commit === undefined ? previousTag : previousOnStep;
      // Versions users skipped are new to them too: what they had says where it starts.
      const from =
        since ??
        previous({
          tags,
          unit: unit.name,
          version: unit.version,
          format: context.tagFormat,
        });
      const numbers = from
        ? pullRequestNumbers(await context.subjectsReaching(unit, from, commit ?? tag))
        : [];
      return { shipped, numbers: numbers.sort((left, right) => left - right) };
    }),
  );
  const numbers = [...new Set(reached.flatMap(({ numbers: found }) => found))].sort(
    (left, right) => left - right,
  );
  if (numbers.length === 0) return [];
  const prs = await codeHost.pullRequests(numbers);
  const linked = new Map(
    prs.map((pr, index) => [
      numbers[index] ?? pr.number,
      { pr: { repository: pr.repository, number: pr.number }, issues: relatedIssues(pr) },
    ]),
  );
  const targets = targetsOf(linked, reached);
  if (targets.length === 0) return [];
  const existing = await codeHost.comments(targets.map(({ about }) => about));
  return targets.flatMap(({ about, environment, kind, releases }, index) => {
    const pending = releases.filter(
      ({ tag }) =>
        !existing[index]?.some((comment) => comment.includes(releaseMarker(tag, environment))),
    );
    if (pending.length === 0) return [];
    const mention = {
      kind: kind === "pr" ? ("issue" as const) : ("pr" as const),
      refs: uniqueRefs(pending.flatMap(({ refs }) => refs)),
    };
    return [
      {
        label: `comment on ${issueName(about)}: ${pending.map(({ tag }) => tag).join(", ")} on ${environment}`,
        run: () =>
          pending.some(({ test }) => test)
            ? codeHost.upsertComment({
                on: {
                  number: about.number,
                  url: `https://github.com/${about.repository}/pull/${about.number}`,
                },
                marker: TEST_VERSIONS_MARKER,
                body: (previous) =>
                  testVersionsComment({
                    releases: pending,
                    environment,
                    previous,
                    now: new Date(),
                  }),
              })
            : codeHost.comment(
                about,
                releaseComment({
                  about,
                  releases: pending,
                  environment,
                  mention,
                  template: comment,
                }),
              ),
      },
    ];
  });
};

/** Said once a version ships before users have it and the config names no step: silence there is meant. */
const TOLD_LATER: FollowUp = {
  label: "no PR or issue told yet: they hear once your users get it",
  run: () => Promise.resolve(),
};

/**
 * Tells every PR the shipped versions hold, and every issue they relate to, that they are out: one
 * comment per PR or issue, each tag and environment once. Only versions users get do, unless
 * `commentOnReleasesTo` names the steps: a PR's test versions then share one comment, edited.
 */
export const releaseComments = ({
  codeHost,
  sourceControl,
  apps,
  comment,
  commentOnReleasesTo,
}: ReleaseCommentsOptions): Feature => ({
  type: "feature",
  name: "release-comments",
  adapters: [codeHost, sourceControl],
  options: {
    ...(apps ? { apps } : {}),
    ...(comment ? { comment } : {}),
    ...(commentOnReleasesTo ? { commentOnReleasesTo } : {}),
  },
  check: ({ environments }) => {
    const unknown = commentOnReleasesTo?.find((step) => !environments.includes(step));
    return unknown === undefined
      ? null
      : `release-comments commentOnReleasesTo names ${unknown}: the release ships to ${environments.join(", ")}`;
  },
  requirements: () => [
    ...(codeHost.requirements?.() ?? []),
    ...(sourceControl.requirements?.() ?? []),
  ],
  afterShip: async (context, shipped) => {
    const ours = shipped.filter(({ unit }) => !apps || apps.includes(unit.name));
    const picked = ours.filter(({ commit, environment }) =>
      commentOnReleasesTo ? commentOnReleasesTo.includes(environment) : commit === undefined,
    );
    if (picked.length === 0) return ours.length > 0 && !commentOnReleasesTo ? [TOLD_LATER] : [];
    const host = context.open(codeHost);
    const tags = await context.open(sourceControl).tags();
    return followUpsOf(host, context, tags, picked, comment);
  },
});
