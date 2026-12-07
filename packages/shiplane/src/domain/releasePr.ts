import type { AppBump } from "./changes";

export interface OpenPr {
  number: number;
  url: string;
  /** The commit the PR's branch stands on, when the host says: main moving past it makes the PR stale. */
  head?: string;
}

/** Whether a release PR merges from the terminal, or waits for someone else to approve it. */
export type Approval = "none" | "required";

export type MergeMethod = "--squash" | "--merge" | "--rebase";

/** What the pull request page offers: the methods the repository allows, and the one it preselects. */
export interface MergeMethods {
  allowed: MergeMethod[];
  preselected: MergeMethod | null;
}

export type ReleaseStep =
  { step: "wait-merge"; prs: OpenPr[] } | { step: "release-pr" } | { step: "ship" };

/**
 * Where `pnpm shiplane` picks up, from what main and GitHub hold right now. A merged release is
 * tagged and shipped before the next one is opened.
 */
export const nextStep = ({
  pending,
  releasePrs,
  untagged,
}: {
  pending: number;
  /** The open release PR, if any; older releases may have left one per app. */
  releasePrs: OpenPr[];
  /** Versions a merged release moved that have no tag or release notes yet. */
  untagged: number;
}): ReleaseStep => {
  if (releasePrs.length > 0) return { step: "wait-merge", prs: releasePrs };
  if (pending > 0 && untagged === 0) return { step: "release-pr" };
  return { step: "ship" };
};

// The tool's own name: a branch a person names chore/release-notes is never taken for one.
export const RELEASE_BRANCH_PREFIX = "shiplane/release-";

export const twoDigits = (value: number) => String(value).padStart(2, "0");

export const releaseBranchName = (now: Date) =>
  `${RELEASE_BRANCH_PREFIX}${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}-${twoDigits(now.getHours())}${twoDigits(now.getMinutes())}`;

const MAX_LINE = 100;

// commitlint caps a header at 100; a squash merge appends " (#12345)", so a title keeps 9 spare.
export const MAX_TITLE = MAX_LINE - " (#12345)".length;

/** Whether a title still fits once a squash merge appends its PR number. */
export const titleFits = (title: string) => title.length <= MAX_TITLE;

/** Whether a unit's module only versions and tags it: nothing deploys or builds it. */
export type ReleaseOnly = (app: string) => boolean;

const RELEASE_PREFIX = "chore(release): ";

const counted = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const named = (bumps: AppBump[]) => bumps.map(({ app, to }) => `${app} ${to}`).join(", ");

/** The apps by name and version, else counted when they outgrow the header. */
const appsPart = (apps: AppBump[], packagesPart: string) => {
  const listed = [named(apps), packagesPart].filter(Boolean).join(" with ");
  if (titleFits(`${RELEASE_PREFIX}${listed}`)) return listed;
  return [counted(apps.length, "app"), packagesPart].filter(Boolean).join(" and ");
};

/**
 * One release's title, short enough for commitlint: the units that deploy or build by version, then
 * the release-only packages counted, `chore(release): web 2.1.0, api 1.4.0 with 24 packages`. A
 * lone package is named, `chore(release): ui 1.2.0`. Tagging reads each unit's manifest, never this.
 */
export const releaseTitle = (bumps: AppBump[], releaseOnly: ReleaseOnly = () => false) => {
  if (bumps.length === 0) return `${RELEASE_PREFIX}package changelogs`;
  const apps = bumps.filter(({ app }) => !releaseOnly(app));
  const packages = bumps.filter(({ app }) => releaseOnly(app));
  if (apps.length === 0 && packages.length === 1) return `${RELEASE_PREFIX}${named(packages)}`;
  const packagesPart = packages.length > 0 ? counted(packages.length, "package") : "";
  if (apps.length === 0) return `${RELEASE_PREFIX}${packagesPart}`;
  return `${RELEASE_PREFIX}${appsPart(apps, packagesPart)}`;
};

/** The release commit's body: one line per unit, its old version to its new one. */
export const releaseCommitBody = (bumps: AppBump[]) =>
  bumps.map(({ app, from, to }) => `${app} ${from} -> ${to}`).join("\n");

const move = ({ from, to }: AppBump) => `${from} → ${to}`;

/** Each deploying unit and what its merge ships, as a table. */
const shipsTable = (bumps: AppBump[], onMerge: (bump: AppBump) => string) => {
  const appWidth = Math.max(3, ...bumps.map(({ app }) => app.length));
  const versionWidth = Math.max(7, ...bumps.map((bump) => move(bump).length));
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [
    row(["App".padEnd(appWidth), "Version".padEnd(versionWidth), "On merge"]),
    row(["-".repeat(appWidth), "-".repeat(versionWidth), "--------"]),
    ...bumps.map((bump) =>
      row([bump.app.padEnd(appWidth), move(bump).padEnd(versionWidth), onMerge(bump)]),
    ),
  ];
};

/** A collapsed section; a blank line after the summary lets GitHub render the markdown inside. */
const collapsed = (summary: string, lines: string[]) => [
  "",
  "<details>",
  `<summary>${summary}</summary>`,
  "",
  ...lines,
  "",
  "</details>",
];

/** The release-only units in one collapsed list, their notes left to their changelogs. */
const releaseOnlyList = (bumps: AppBump[]) =>
  bumps.length === 0
    ? []
    : [
        ...collapsed(
          `${bumps.length} release-only unit${bumps.length === 1 ? "" : "s"}`,
          bumps.map((bump) => `- ${bump.app} ${move(bump)}`),
        ),
        "",
        "Their notes stay in each one's CHANGELOG.md and in the release published when it is tagged.",
      ];

/** Each deploying unit's notes, collapsed, as the changesets wrote them. */
const releaseNotes = (bumps: AppBump[]) =>
  bumps.flatMap(({ app, to, notes }) =>
    notes.length > 0
      ? collapsed(
          `${app} ${to}`,
          notes.map((note) => `- ${note}`),
        )
      : [],
  );

/**
 * The release PR's body; `onMerge` says what happens to each unit once it is merged, `where` where
 * the run ships them, such as "to staging".
 */
export const releasePrBody = (
  bumps: AppBump[],
  onMerge: (bump: AppBump) => string,
  where: string,
  releaseOnly: ReleaseOnly = () => false,
) => {
  const deploying = bumps.filter(({ app }) => !releaseOnly(app));
  const versioned = bumps.filter(({ app }) => releaseOnly(app));
  const overview =
    bumps.length === 0
      ? ["Internal packages only: changelogs, nothing ships."]
      : deploying.length === 0
        ? ["Nothing deploys: every unit is versioned and tagged only."]
        : shipsTable(deploying, onMerge);
  return [
    "## 🎯 What & why",
    "",
    `Versions the changesets merged since the last release. Squash and merge it by hand: \`pnpm shiplane\`, still running or run again, tags and ships ${where} once it is merged.`,
    "",
    ...overview,
    ...releaseOnlyList(versioned),
    ...releaseNotes(deploying),
    "",
    "## ✅ Testing",
    "",
    "Versions, changelogs and version files only. No UI change.",
  ].join("\n");
};

const MERGE_BUTTON: { value: MergeMethod; label: string; hint: string }[] = [
  {
    value: "--merge",
    label: "Create a merge commit",
    hint: "every commit, joined by a merge commit",
  },
  { value: "--squash", label: "Squash and merge", hint: "the commits combined into one" },
  { value: "--rebase", label: "Rebase and merge", hint: "every commit, rebased onto main" },
];

/** The methods as GitHub's merge button lists them, preselected as the pull request page does. */
export const mergeChoices = ({ allowed, preselected }: MergeMethods) => {
  const choices = MERGE_BUTTON.filter(({ value }) => allowed.includes(value));
  const initial = preselected && allowed.includes(preselected) ? preselected : choices[0]?.value;
  return { choices, initial };
};

export type WaitAction = "diff" | "merge" | "open";

const WAIT_KEYS: Record<string, WaitAction> = { d: "diff", m: "merge", o: "open" };

/** What a key does while the release waits for its pull request to merge. */
export const waitKey = (name: string | undefined): WaitAction | null =>
  (name && WAIT_KEYS[name]) || null;
