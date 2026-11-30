import type { Environment, IssueRef, LinkedPr } from "shiplane/plugin";
import { isReleaseSubject, issueName } from "shiplane/plugin";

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
  /** Its package name, such as `@shiplane/fly`, shown for a package on npm. */
  packageName?: string;
  /** Whether it is a package on npm, whose page `{links}` links. */
  onNpm?: boolean;
  /** The repository its tag and GitHub Release are in; the commented one when absent. */
  repository?: string;
}

/**
 * A release comment's text, one for the PR and one for each issue it relates to. Placeholders:
 * `{versions}` `**expo-native-guard 0.2.0**`, `{environment}` ` on **<environment>**` (empty on npm's
 * default channel), `{prs}` `#198` (an issue's PRs), `{links}` its release notes and npm page (one
 * release only). A line left empty by a placeholder is dropped.
 */
export interface CommentTemplate {
  pr: string;
  issue: string;
}

/** Ready-made release comments. Use one as it is, or copy it and edit. */
export const releaseCommentPresets = {
  /** `🎉 Included in **expo-native-guard 0.2.0**`, then its release notes and npm links. */
  standard: {
    pr: "🎉 Included in {versions}{environment}\n\n{links}",
    issue: "✅ Shipped in {versions}{environment} by {prs}\n\n{links}",
  },
  /** The same first line, no links. */
  compact: {
    pr: "🎉 Included in {versions}{environment}",
    issue: "✅ Shipped in {versions}{environment} by {prs}",
  },
} as const satisfies Record<string, CommentTemplate>;

const versionsOf = (releases: readonly Release[]) => {
  const named = releases.map(({ unit, version }) => `**${version}** (${unit})`);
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
  /** Unset: the one-line comment shiplane has always posted. */
  template?: CommentTemplate;
}) => {
  if (template) return fromTemplate({ about, releases, environment, mention, template });
  const links = mentions(about, mention.kind, mention.refs);
  const [only] = releases;
  const line =
    releases.length === 1 && only
      ? `in version **${only.version}** (${only.unit}${links}).`
      : `in versions ${versionsOf(releases)}${links}.`;
  const markers = releases.map(({ tag }) => releaseMarker(tag, environment)).join("\n");
  return `🚀 Released to **${environment}** ${line}\n\n${markers}`;
};

/** The channel npm installs by default: a comment names any other environment. */
const DEFAULT_CHANNEL = "latest";

// A package is known by its npm name, an app by its unit's.
const nameOf = (release: Release) =>
  `${release.onNpm ? (release.packageName ?? release.unit) : release.unit} ${release.version}`;
const notesOf = (about: IssueRef, release: Release) =>
  `https://github.com/${release.repository ?? about.repository}/releases/tag/${encodeURIComponent(release.tag)}`;
const npmOf = (release: Release) =>
  `https://www.npmjs.com/package/${release.packageName ?? release.unit}/v/${release.version}`;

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
  const [only] = releases;
  const values: Record<string, string> = {
    "{versions}": listed(releases.map((release) => `**${nameOf(release)}**`)),
    "{environment}": environment === DEFAULT_CHANNEL ? "" : ` on **${environment}**`,
    "{prs}": listed(
      mention.kind === "pr"
        ? mention.refs.map((ref) =>
            ref.repository === about.repository ? `#${ref.number}` : issueName(ref),
          )
        : [],
    ),
    // Links only for one release: with several, the names say it all.
    "{links}":
      releases.length === 1 && only
        ? [
            `[Release notes](${notesOf(about, only)})`,
            ...(only.onNpm ? [`[npm](${npmOf(only)})`] : []),
          ].join(" · ")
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
