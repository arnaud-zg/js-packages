const SHORT_SHA = 7;

/** The marker a try's pull request comment opens with, to find it again. */
export const TRY_COMMENT_MARKER = "<!-- shiplane:branch-release -->";
/** Earlier tries the comment keeps: past that, the oldest go, so it stays under the host's limit. */
const MAX_EARLIER = 30;

/** The repository a pull request address belongs to, such as `https://github.com/o/r`; else null. */
export const repositoryOfPr = (url: string) =>
  /^(https?:\/\/.+?)\/pull\/\d+$/.exec(url)?.[1] ?? null;

/** One try the pull request comment remembers: its commit and what it published. */
interface Build {
  sha: string;
  versions: { name: string; version: string }[];
}

// Hidden in the comment, one per build, newest first: `<!-- shiplane:build <sha> <name>@<version>… -->`.
const BUILD_LINE = /^<!-- shiplane:build (\S+) ([^\n]*?) -->$/gm;

const buildLine = ({ sha, versions }: Build) =>
  `<!-- shiplane:build ${sha} ${versions.map(({ name, version }) => `${name}@${version}`).join(" ")} -->`;

/** The builds an earlier comment remembers, newest first; none when it is not one of shiplane's. */
const buildsIn = (body: string | null): Build[] =>
  [...(body ?? "").matchAll(BUILD_LINE)].map(([, sha = "", specs = ""]) => ({
    sha,
    versions: specs
      .split(" ")
      .filter(Boolean)
      .map((spec) => {
        const at = spec.lastIndexOf("@");
        return { name: spec.slice(0, at), version: spec.slice(at + 1) };
      }),
  }));

const commitLink = (sha: string, repository: string | null) => {
  const short = `\`${sha.slice(0, SHORT_SHA)}\``;
  return repository ? `[${short}](${repository}/commit/${sha})` : short;
};

/** Earlier tries, folded: one short row each, as npm keeps every version. */
const historyTable = (earlier: readonly Build[], repository: string | null) => {
  if (earlier.length === 0) return "";
  const rows = earlier.map(({ sha, versions }) => {
    const shown = [...new Set(versions.map(({ version }) => version))];
    return `| ${commitLink(sha, repository)} | ${shown.map((version) => `\`${version}\``).join(", ")} | ${versions.map(({ name }) => name).join(", ")} |`;
  });
  return [
    `<details><summary>Earlier tries (${earlier.length})</summary>`,
    "",
    "| Commit | Version | Packages |",
    "| --- | --- | --- |",
    ...rows,
    "</details>",
    "",
    "",
  ].join("\n");
};

/** One unit of a branch that is live, and how a person gets it. */
export interface Tried {
  name: string;
  version: string;
  /** The line that installs a package. */
  install?: string;
  /** Where an app opens. */
  url?: string | null;
  /** Where it went, for an app with no address to open. */
  where?: string;
}

const getIt = ({ install, url, where = "" }: Tried) =>
  install ? `\`${install}\`` : url ? `[${url}](${url})` : where;

/** The one comment a pull request keeps about its tries, rewritten by each. */
export const tryComment = ({
  sha,
  branch,
  repository,
  tried,
  previous,
}: {
  sha: string;
  branch: string;
  /** The repository's web address, to link commits; null names them plainly. */
  repository: string | null;
  tried: readonly Tried[];
  /** The comment this one replaces, whose builds it keeps. */
  previous: string | null;
}) => {
  const earlier = buildsIn(previous)
    .filter((build) => build.sha !== sha)
    .slice(0, MAX_EARLIER);
  const versions = tried.map(({ name, version }) => ({ name, version }));
  return [
    TRY_COMMENT_MARKER,
    "### 🧪 Try this branch",
    `Built from ${commitLink(sha, repository)} on \`${branch}\`. Temporary: it is not a release, and can't be promoted.`,
    "",
    "| What | Version | Get it |",
    "| --- | --- | --- |",
    ...tried.map((entry) => `| ${entry.name} | \`${entry.version}\` | ${getIt(entry)} |`),
    "",
    `${historyTable(earlier, repository)}<sub>Updated by shiplane on each try, same comment.</sub>`,
    ...[{ sha, versions }, ...earlier].map(buildLine),
    "",
  ].join("\n");
};
