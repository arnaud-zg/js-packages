import { compareVersions } from "./versions";

/** Tag formats a config can name instead of writing one out. */
export const TAG_FORMATS = {
  /** `api@1.2.0`: one tag per unit, as changesets tags a monorepo. */
  package: "{name}@{version}",
  /**
   * `my-plugin--v1.2.0`: an agent plugin's tag. Claude Code resolves versions from it; Gemini CLI and
   * Codex install from any tag, so one tag serves all three.
   */
  plugin: "{name}--v{version}",
  /** `v1.2.0`: a repository that releases one unit, the most common tag there is. */
  single: "v{version}",
  /** `api/v1.2.0`: a tag per folder, as Go requires for a module below the repository root. */
  module: "{name}/v{version}",
} as const;

export type TagFormatName = keyof typeof TAG_FORMATS;

/** How a tag names a unit's version unless the config says otherwise. */
export const DEFAULT_TAG_FORMAT = TAG_FORMATS.package;

/** Whether a config names one of the tag formats instead of writing one out. */
export const isTagFormatName = (format: string): format is TagFormatName =>
  Object.hasOwn(TAG_FORMATS, format);

/** A format's name resolved to the format; anything else is a format already. */
export const tagFormatNamed = (format: string): string =>
  isTagFormatName(format) ? TAG_FORMATS[format] : format;

/** A unit's tag for a version, through a format like `v{version}` or `{name}--v{version}`. */
export const tagName = (app: string, version: string, format: string = DEFAULT_TAG_FORMAT) =>
  format.replaceAll("{name}", app).replaceAll("{version}", version);

/** The version a tag names for a unit, or null when the tag is not one of its own. */
export const versionIn = (tag: string, unit: string, format: string = DEFAULT_TAG_FORMAT) => {
  const [before = "", after = ""] = tagName(unit, "\0", format).split("\0");
  if (!tag.startsWith(before) || !tag.endsWith(after)) return null;
  const version = tag.slice(before.length, tag.length - after.length);
  return /^\d/.test(version) ? version : null;
};

/**
 * The tag a unit had before this version, by version order. Null for its first release. Before a
 * version users get, test versions do not count: they never had them.
 */
export const previousTag = ({
  tags,
  unit,
  version,
  format = DEFAULT_TAG_FORMAT,
}: {
  tags: ReadonlySet<string>;
  unit: string;
  version: string;
  format?: string;
}) => {
  const [newest] = [...tags]
    .flatMap((tag) => versionIn(tag, unit, format) ?? [])
    .filter((candidate) => version.includes("-") || !candidate.includes("-"))
    .filter((candidate) => compareVersions(candidate, version) < 0)
    .sort((left, right) => compareVersions(right, left));
  return newest === undefined ? null : tagName(unit, newest, format);
};

export interface TagCandidate {
  /** The unit's name. */
  app: string;
  version: string;
  /** The commit that brought this version, as `git log -S` finds it. */
  commit: { sha: string; subject: string };
  /** No version of the unit was ever tagged: the commit that added it brings its first release. */
  first?: boolean;
  /**
   * Whether the commit's own change to the unit's manifest moved it to this version, read before and
   * after; absent when the manifests could not be read.
   */
  moved?: boolean;
}

/**
 * No tag names any version of the unit users got: the version it holds is its first release. 0.0.0 is a
 * unit never versioned, waiting for its first changeset.
 */
export const firstRelease = (
  app: string,
  version: string,
  tags: ReadonlySet<string>,
  format: string = DEFAULT_TAG_FORMAT,
) => {
  const released = [...tags].some((tag) => versionIn(tag, app, format)?.includes("-") === false);
  return version !== "0.0.0" && !released;
};

export interface ReleaseTag {
  /** The unit's name. */
  app: string;
  version: string;
  tag: string;
  sha: string;
  needsTag: boolean;
  needsNotes: boolean;
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A release pull request's subject: `chore(api): release v0.0.4`, or `chore(release): ...` for several. */
export const isReleaseSubject = (subject: string) =>
  subject.startsWith("chore(release):") || /^chore\([^)]+\): release v\d/.test(subject);

/**
 * A family a title names by its root brings the root and every `root-*`: `shiplane and 7 plugins
 * v0.1.0` at that version, `shiplane v0.2.0 and 7 plugins` with each plugin at whichever it moved to.
 */
const FAMILY =
  /(?:: |, | and )(\S+?)(?: v(\S+?))? and \d+ (?:plugins?|more [a-z ]+?)(?: v(\S+?))?(?=,| and | \(#\d+\)$|$)/g;
const inFamily = (app: string, version: string, subject: string) =>
  [...subject.matchAll(FAMILY)].some(([, root, rootVersion, shared]) => {
    if (!root) return false;
    if (app === root) return (rootVersion ?? shared) === version;
    return app.startsWith(`${root}-`) && (shared === undefined || shared === version);
  });

const familyRelease = (app: string, subject: string) => {
  const root = /^chore\(([^)]+)\): release v\d/.exec(subject)?.[1];
  return root !== undefined && root !== "release" && app.startsWith(`${root}-`);
};

// Older titles named versions without the v ("chore(release): api 0.0.3 brings ..."): both count.
const namedInSubject = ({ app, version, commit }: TagCandidate) => {
  const exact = `${literal(version)}(?![\\w.])`;
  return (
    new RegExp(`^chore\\(${literal(app)}\\): release v${exact}`).test(commit.subject) ||
    // A family's release names its root alone: each `root-*` came with it, at whatever version.
    familyRelease(app, commit.subject) ||
    (commit.subject.startsWith("chore(release):") &&
      (new RegExp(`(?:: |, | and )${literal(app)} v?${exact}`).test(commit.subject) ||
        // A title naming some units and counting the rest: the commit that changed the version is it.
        /\band \d+ more(?: [a-z ]+?)?(?: \(#\d+\))?$/.test(commit.subject) ||
        // An early release titled by its count alone: the commit that changed the version is it.
        /^chore\(release\): \d+ (?:(?:web |mobile )?apps?|packages?|services?|tools?)(?: \(#\d+\))?$/.test(
          commit.subject,
        ) ||
        inFamily(app, version, commit.subject)))
  );
};

/**
 * A release commit brought the version when its own manifest change moved the unit there: exact,
 * whatever its title names or counts. Without the manifests, the title is read as before.
 */
export const cameWithRelease = (candidate: TagCandidate) =>
  candidate.moved === undefined
    ? namedInSubject(candidate)
    : candidate.moved && isReleaseSubject(candidate.commit.subject);

/** The tags and release notes still missing for the versions releases brought. */
export const releaseTags = (
  candidates: TagCandidate[],
  tags: Set<string>,
  notes: Set<string>,
  format: string = DEFAULT_TAG_FORMAT,
): ReleaseTag[] =>
  candidates
    .filter((candidate) => candidate.first === true || cameWithRelease(candidate))
    .flatMap(({ app, version, commit }) => {
      const tag = tagName(app, version, format);
      const needsTag = !tags.has(tag);
      const needsNotes = !notes.has(tag);
      return needsTag || needsNotes
        ? [{ app, version, tag, sha: commit.sha, needsTag, needsNotes }]
        : [];
    });

const FENCE = /^\s*(```|~~~)/;
/** A line that opens its own block: heading, list item, quote, table row, rule or HTML. */
const BLOCK_START = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||<|(?:[-*_]\s*){3,}$)/;
/** A line whose break is kept: heading, table row, or a hard break (two spaces or a backslash). */
const KEEPS_BREAK = /^\s*(#{1,6}\s|\|)|( {2}|\\)$/;

/**
 * Joins the soft line breaks of hard-wrapped markdown, so each paragraph or list item is one line.
 * GitHub release notes and pull request bodies render every newline as a break, which splits a
 * prettier-wrapped CHANGELOG mid-sentence. Blank lines, headings, nested list items, tables and
 * fenced code stay as written.
 */
export const unwrapSoftBreaks = (markdown: string) => {
  const lines: string[] = [];
  let fenced = false;
  let joinable = false;
  for (const line of markdown.split("\n")) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      lines.push(line);
      joinable = false;
    } else if (fenced || line.trim() === "" || BLOCK_START.test(line) || !joinable) {
      lines.push(line);
      joinable = !fenced && line.trim() !== "" && !KEEPS_BREAK.test(line);
    } else {
      lines[lines.length - 1] = `${lines[lines.length - 1]} ${line.trim()}`;
      joinable = !KEEPS_BREAK.test(line);
    }
  }
  return lines.join("\n");
};

/**
 * What a version brings users who had `since`: its own section, then those of the versions between
 * them, each under its title. Its own section alone when they had the one just before.
 */
export const changelogSince = (
  changelog: string,
  version: string,
  { versions, since }: { versions: readonly string[]; since: string | null },
) => {
  const between = versions
    .filter((candidate) => !candidate.includes("-") && compareVersions(candidate, version) < 0)
    .filter((candidate) => since !== null && compareVersions(candidate, since) > 0)
    .sort((left, right) => compareVersions(right, left));
  const own = changelogSection(changelog, version);
  return [
    own,
    ...between.map((candidate) => `## ${candidate}\n\n${changelogSection(changelog, candidate)}`),
  ].join("\n\n");
};

/** One version's section of a changesets CHANGELOG.md, used as its release notes. */
export const changelogSection = (changelog: string, version: string) => {
  const section = changelog.split(`\n## ${version}\n`)[1]?.split("\n## ")[0]?.trim();
  return section ? unwrapSoftBreaks(section) : `No changelog entry for ${version}.`;
};
