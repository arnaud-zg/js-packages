import type { Environment, IssueRef, LinkedPr, ReleasePage } from "shiplane/plugin";
import { isReleaseSubject, issueName } from "shiplane/plugin";

import { membersOf, nameOf, othersOf, pageLinks, releaseFamilies } from "./release-families";

/** The pull requests squash-merged as these subjects (`... (#1912)`), release PRs aside. */
export const pullRequestNumbers = (subjects: readonly string[]): number[] => [
  ...new Set(
    subjects.flatMap((subject) => {
      const found = /\(#(\d+)\)\s*$/.exec(subject)?.[1];
      return found && !isReleaseSubject(subject) ? [Number(found)] : [];
    }),
  ),
];

const sameIssue = (left: IssueRef, right: IssueRef) =>
  left.repository === right.repository && left.number === right.number;

/**
 * What GitHub says a PR closes, plus the template's commented `<!-- Ticket: owner/name#123 -->`
 * line. In that line a bare `#123` counts only right after `Ticket:`: later ones are stacked PRs.
 */
export const relatedIssues = (pr: LinkedPr): IssueRef[] => {
  const ticket = /<!--\s*Ticket:([\s\S]*?)-->/.exec(pr.body)?.[1] ?? "";
  const named = [...ticket.matchAll(/([\w.-]+\/[\w.-]+)#(\d+)/g)].map(([, repository, number]) => ({
    repository: repository ?? pr.repository,
    number: Number(number),
  }));
  const bare = /^\s*#(\d+)\b/.exec(ticket)?.[1];
  const all = [
    ...pr.closes,
    ...named,
    ...(bare ? [{ repository: pr.repository, number: Number(bare) }] : []),
  ];
  return all.filter((issue, index) => all.findIndex((other) => sameIssue(issue, other)) === index);
};

/** The hidden line that says a comment was already posted for this tag on this environment. */
export const releaseMarker = (tag: string, environment: Environment) =>
  `<!-- shiplane-release: ${tag} ${environment} -->`;

const mentions = (about: IssueRef, kind: "pr" | "issue", refs: readonly IssueRef[]) => {
  if (refs.length === 0) return "";
  const links = refs
    .map((ref) => (ref.repository === about.repository ? `#${ref.number}` : issueName(ref)))
    .join(", ");
  const word = kind === "pr" ? "PR" : refs.length > 1 ? "issues" : "issue";
  return `, ${word} ${links}`;
};

export interface Release {
  unit: string;
  version: string;
  tag: string;
  /** The name people know it by, such as `@shiplane/fly`; the unit's name when absent. */
  name?: string;
  /** Where people get it, such as its npm page, as its module says. */
  page?: ReleasePage;
  /** The repository its tag and GitHub Release are in; the commented one when absent. */
  repository?: string;
  /** A test version, which has no release notes. */
  test?: boolean;
}

/**
 * A release comment's text, one for the PR and one for each issue it relates to. Placeholders:
 * `{versions}` `**expo-native-guard 0.2.0**`, `{environment}` ` on **<environment>**` (empty on the
 * release channel), `{prs}` `#198` (an issue's PRs), `{links}` the page each release's
 * module names, such as npm or its site, after the release notes when there is one release or one
 * family, `{packages}` a collapsed list of what
 * shipped with a family's root. A line left empty by a placeholder is dropped.
 *
 * A family, such as `shiplane` and every `shiplane-*` at its version, reads `**shiplane 0.6.0** (+8 more)`.
 * A test version never reads this text: it has a table of its own.
 */
export interface CommentTemplate {
  pr: string;
  issue: string;
}

/** Ready-made release comments. Use one as it is, or copy it and edit. */
export const releaseCommentPresets = {
  /** `🎉 Released in **expo-native-guard 0.2.0**`, then its release notes and page links. */
  standard: {
    pr: "🎉 Released in {versions}{environment}\n\n{links}\n\n{packages}",
    issue: "✅ Shipped in {versions}{environment} by {prs}\n\n{links}\n\n{packages}",
  },
  /** The same first line, no links. */
  compact: {
    pr: "🎉 Released in {versions}{environment}",
    issue: "✅ Shipped in {versions}{environment} by {prs}",
  },
} as const satisfies Record<string, CommentTemplate>;

const versionsOf = (releases: readonly Release[]) => {
  const named = releaseFamilies(releases).map(({ lead, members }) => {
    const others = members.length === 0 ? "" : ` and ${members.length} more`;
    return `**${lead.version}** (${lead.unit}${others})`;
  });
  const last = named.pop() ?? "";
  return named.length === 0 ? last : `${named.join(", ")} and ${last}`;
};

/**
 * What a PR or an issue reads once releases it went into ship: short, in English.
 * An issue names its PRs, a PR names its issues.
 */
export const releaseComment = ({
  about,
  releases,
  environment,
  mention,
  template,
}: {
  about: IssueRef;
  releases: readonly Release[];
  environment: Environment;
  mention: { kind: "pr" | "issue"; refs: readonly IssueRef[] };
  /** Unset: one line, then where to open what shipped. */
  template?: CommentTemplate;
}) => {
  if (template) return fromTemplate({ about, releases, environment, mention, template });
  const links = mentions(about, mention.kind, mention.refs);
  const [only] = releases;
  const families = releaseFamilies(releases);
  const many = families.length > 1;
  const line =
    releases.length === 1 && only
      ? `in version **${only.version}** (${only.unit}${links}).`
      : `in ${many ? "versions" : "version"} ${versionsOf(releases)}${links}.`;
  const markers = releases.map(({ tag }) => releaseMarker(tag, environment)).join("\n");
  return [`🚀 Released to **${environment}** ${line}`, pageLinks(families).join(" · "), markers]
    .filter(Boolean)
    .join("\n\n");
};

const notesOf = (about: IssueRef, release: Release) =>
  `https://github.com/${release.repository ?? about.repository}/releases/tag/${encodeURIComponent(release.tag)}`;

/** `a`, `a and b`, `a, b and c`. */
const listed = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** A comment from a template: each placeholder filled, the lines it left empty dropped. */
const fromTemplate = ({
  about,
  releases,
  environment,
  mention,
  template,
}: {
  about: IssueRef;
  releases: readonly Release[];
  environment: Environment;
  mention: { kind: "pr" | "issue"; refs: readonly IssueRef[] };
  template: CommentTemplate;
}) => {
  const families = releaseFamilies(releases);
  const only = families.length === 1 ? families[0]?.lead : undefined;
  const values: Record<string, string> = {
    "{versions}": listed(
      families.map(
        (family) => `**${nameOf(family.lead)} ${family.lead.version}**${othersOf(family)}`,
      ),
    ),
    "{environment}": ` on **${environment}**`,
    "{prs}": listed(
      mention.kind === "pr"
        ? mention.refs.map((ref) =>
            ref.repository === about.repository ? `#${ref.number}` : issueName(ref),
          )
        : [],
    ),
    // Release notes only for one release or one family's root: with several, each has its own.
    "{links}": [
      ...(only ? [`[Release notes](${notesOf(about, only)})`] : []),
      ...pageLinks(families),
    ].join(" · "),
    "{packages}": families.some(({ members }) => members.length > 0)
      ? `<details><summary>Released with it</summary>${families
          .filter(({ members }) => members.length > 0)
          .map((family) => membersOf(family, (release) => `${nameOf(release)} ${release.version}`))
          .join("<br>")}</details>`
      : "",
  };
  const text = Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(key, () => value),
    mention.kind === "pr" ? template.issue : template.pr,
  );
  const body = text
    .split("\n\n")
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .join("\n\n");
  const markers = releases.map(({ tag }) => releaseMarker(tag, environment)).join("\n");
  return `${body}\n\n${markers}`;
};
