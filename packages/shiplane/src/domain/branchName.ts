const MAX_SLUG = 40;
const SHORT_SHA = 7;
// npm refuses a dist-tag it can read as a semver range; from [a-z0-9-] only these parse as one.
const SEMVER_RANGE = /^v?(\d+|x)$/;
// A numeric prerelease identifier with a leading zero is not valid semver.
const LEADING_ZERO_NUMBER = /^0\d+$/;

/** A branch name as a version and a tag take it: `feat/X_y` reads `feat-x-y`. */
export const branchSlug = (branch: string) =>
  branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, "") || "branch";

const identifier = (text: string) => (LEADING_ZERO_NUMBER.test(text) ? `g${text}` : text);

/** `<current>-<slug>.<short sha>`: the version testers install, never one a release takes. */
export const branchVersion = ({
  current,
  branch,
  sha,
}: {
  current: string;
  branch: string;
  sha: string;
}) => `${current}-${identifier(branchSlug(branch))}.${identifier(sha.slice(0, SHORT_SHA))}`;

/** The npm dist-tag a branch publishes under: its slug, unless npm would refuse it or it is latest. */
export const branchTag = (slug: string) =>
  SEMVER_RANGE.test(slug) || slug === "latest" ? `branch-${slug}` : slug;
