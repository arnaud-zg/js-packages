import {
  BRANCH_COMMENT_MARKER,
  buildLine,
  buildsIn,
  commitLink,
  historyTable,
} from "./branchRelease";

/** Earlier tries the comment keeps: past that, the oldest go, so it stays under the host's limit. */
const MAX_EARLIER = 30;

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
    BRANCH_COMMENT_MARKER,
    "### 🧪 Try this branch",
    `Built from ${commitLink(sha, repository)} on \`${branch}\`. Temporary: it is not a release, and can't be promoted.`,
    "",
    "| What | Version | Get it |",
    "| --- | --- | --- |",
    ...tried.map((entry) => `| ${entry.name} | \`${entry.version}\` | ${getIt(entry)} |`),
    "",
    `${historyTable(earlier, repository, "Earlier tries")}<sub>Updated by shiplane on each try, same comment.</sub>`,
    ...[{ sha, versions }, ...earlier].map(buildLine),
    "",
  ].join("\n");
};
