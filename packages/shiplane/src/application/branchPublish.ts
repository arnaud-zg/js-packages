import path from "node:path";

import type { BranchPublished } from "../domain/branchRelease";
import type { OpenPr } from "../domain/releasePr";
import type { Channel } from "../domain/testChannel";
import type { ReleaseUnit } from "../domain/unit";
import type { Shipped } from "../modules/module";
import type { Job } from "../ports/delivery.port";
import type { Files } from "../ports/files.port";
import type { PublishedContents } from "../ports/package-registry.port";
import type { ReleaseContext } from "./context";
import type { PackageJson } from "./manifest";
import type { Outcome } from "./shipSteps";
import type { Step } from "./steps";
import {
  BRANCH_COMMENT_MARKER,
  branchComment,
  installLine,
  installSpec,
  repositoryOfPr,
  tagWords,
} from "../domain/branchRelease";
import { moves } from "../domain/changes";
import { tagName } from "../domain/tags";
import { isNumbered, nextNumber, sharedNumbers, testTag, testVersion } from "../domain/testChannel";
import { plural, size } from "../domain/words";
import { buildingIfNeeded } from "./buildIfNeeded";
import { runFollowUps } from "./followUps";
import { readManifest } from "./manifest";
import { MANIFEST } from "./readScope";
import { signIn, signInsOf } from "./requirements";
import { paint, reasonOf } from "./say";
import { writeTestPlan, writeTestResult } from "./shipSteps";
import { runSteps } from "./steps";
import {
  decideContext,
  detailsOf,
  entry,
  isRegistry,
  runHere,
  shippedOf,
  shipPlanOf,
  unitTarget,
} from "./targets";

/** Where this checkout stands, as a branch release reads it. */
export interface Here {
  branch: string;
  head: string;
  defaultBranch: string;
  /** Where origin's default branch stands, fetched as the position was read. */
  originMain: string;
}

/** One unit a branch release publishes, at its branch version. */
interface Candidate {
  unit: ReleaseUnit;
  version: string;
}

/** What a test release publishes, on which channel and npm tag, and the pending units it cannot test yet. */
export interface BranchPlan {
  channel: Channel;
  tag: string;
  publish: Candidate[];
  others: string[];
}

/**
 * The units a test version covers: what the pending changesets release, each at the version the
 * next release gives it, so a test version always sorts above the last release. The same on every
 * branch: a changeset says what is meant to ship, a diff only what moved.
 */
const pendingUnits = async (
  context: ReleaseContext,
): Promise<{ unit: ReleaseUnit; base: string }[]> => {
  const releases = moves(await context.services.versioning.plan([], []));
  return context.release.units.flatMap((unit) => {
    const next = releases.find(({ name }) => name === unit.packageName)?.newVersion;
    return next ? [{ unit, base: next }] : [];
  });
};

/** The versions the unit's registry holds, to number a channel's next one. */
const publishedVersionsOf = async (context: ReleaseContext, unit: ReleaseUnit, here: Here) => {
  const target = unitTarget(context, {
    unit,
    environment: entry(context),
    commit: here.head,
    defaultBranch: here.defaultBranch,
  });
  const read = target?.module.publishedVersions;
  if (!target || !read) throw new Error(`${unit.name}'s registry cannot list its versions`);
  return read(decideContext(context), target.input);
};

/**
 * The units this test version covers, at test versions on the channel: npm packages publish, the
 * other units are not available as test releases yet. A numbered channel reads each package's
 * published versions for its next number; a fixed group's packages share one.
 */
export const planBranch = async (
  context: ReleaseContext,
  { here, channel }: { here: Here; channel: Channel },
): Promise<BranchPlan> => {
  const changed = await pendingUnits(context);
  const groups = (await context.services.versioning.fixedGroups?.()) ?? [];
  const numbered = await Promise.all(
    changed
      .filter(({ unit }) => isRegistry(context, unit))
      .map(async ({ unit, base }) => ({
        unit,
        name: unit.packageName,
        next: base,
        number: isNumbered(channel)
          ? nextNumber({
              published: await publishedVersionsOf(context, unit, here),
              next: base,
              channel,
            })
          : 0,
      })),
  );
  const publish = sharedNumbers(numbered, groups).map(({ unit, next, number }) => ({
    unit,
    version: testVersion({ next, channel, branch: here.branch, sha: here.head, n: number }),
  }));
  return {
    channel,
    tag: testTag(channel, here.branch),
    publish,
    others: changed.filter(({ unit }) => !isRegistry(context, unit)).map(({ unit }) => unit.name),
  };
};

const manifestFile = ({ unit }: Candidate) => path.posix.join(unit.dir, MANIFEST);

const writeVersion = (files: Files, candidate: Candidate) => {
  const manifest = readManifest({ files, dir: candidate.unit.dir });
  if (!manifest) return;
  const versioned = { ...manifest, version: candidate.version };
  files.write(manifestFile(candidate), `${JSON.stringify(versioned, null, 2)}\n`);
};

/** The step that writes each branch version into its package.json, for npm to publish. */
const versionStep = ({ files }: ReleaseContext, publish: readonly Candidate[]): Step => ({
  label: `set ${publish.map(({ unit, version }) => `${unit.name} ${version}`).join(", ")}`,
  run: () => Promise.resolve(publish.forEach((candidate) => writeVersion(files, candidate))),
});

/**
 * One package as the branch release publishes it: its name on the registry, then its steps by
 * phase. Every package's `prepare` runs before any `publish`, so the writes that need a one-time
 * code go back to back; `cleanup` runs once all are through.
 */
interface Publishing {
  published: BranchPublished;
  /** What the features read once it is out: on the channel, from this commit. */
  shipped: Shipped;
  /** What the registry shows the published version holds; null when it cannot say. */
  contents: () => Promise<PublishedContents | null>;
  prepare: Step[];
  publish: Step[];
  cleanup: Step[];
}

const NPM_REGISTRY = /^https?:\/\/registry\.npmjs\.(org|com)\/?$/;

/** Whether npm publishes the package to its public registry: no `publishConfig.registry` elsewhere. */
const publishesToNpmjs = (manifest: PackageJson | null) => {
  const config = manifest && "publishConfig" in manifest ? manifest.publishConfig : undefined;
  const registry =
    typeof config === "object" && config !== null && "registry" in config
      ? config.registry
      : undefined;
  return typeof registry !== "string" || NPM_REGISTRY.test(registry);
};

/** One unit at its branch version, as its registry publishes it under the branch's tag. */
const publishingOf = (
  context: ReleaseContext,
  {
    candidate,
    here,
    tag,
    channel,
  }: { candidate: Candidate; here: Here; tag: string; channel: Channel },
): Publishing[] => {
  const unit = { ...candidate.unit, version: candidate.version };
  const target = unitTarget(context, {
    unit,
    environment: entry(context),
    commit: here.head,
    defaultBranch: here.defaultBranch,
  });
  if (!target) return [];
  const input = { ...target.input, distTag: tag };
  const name = target.module.publishedName?.(decideContext(context), input) ?? unit.packageName;
  const onNpmjs = publishesToNpmjs(readManifest({ files: context.files, dir: unit.dir }));
  const { jobs } = shipPlanOf(context, target.module, input);
  const tagged = `${name}@${candidate.version}`;
  // What publishes is built from this commit, never a dist left from before.
  const build = buildingIfNeeded(context, { unit, tag: tagged, jobs });
  // No release tag names a test version: its record names the commit, on the channel.
  const record = {
    ref: here.head,
    environment: channel,
    provider: target.module.provider,
    details: detailsOf(context, target.module, input, { via: "local", jobs, branch: here.branch }),
  };
  const phase = (label: string, job: Job): Step => ({
    label,
    run: () => runHere(context, job, record),
  });
  return [
    {
      published: { name, version: candidate.version, tag, onNpmjs },
      shipped: {
        ...shippedOf(
          context,
          { unit, module: target.module, input },
          tagName(unit.name, candidate.version, context.release.tagFormat),
          channel,
        ),
        commit: here.head,
      },
      contents: async () =>
        (await target.module.contents?.(decideContext(context), input).catch(() => null)) ?? null,
      prepare: [
        ...(build ? [build] : []),
        ...jobs.flatMap(({ before }) =>
          before?.length ? [phase(`pack ${tagged}`, { label: tagged, local: before })] : [],
        ),
      ],
      publish: jobs.map((job) => phase(job.label, { ...job, before: [], cleanup: [] })),
      cleanup: jobs.flatMap(({ cleanup }) =>
        cleanup?.length ? [phase(`clean ${tagged}`, { label: tagged, local: [], cleanup })] : [],
      ),
    },
  ];
};

/**
 * A step that notes how far its package got: failed when it fails, or from the start of a publish
 * step, until the package's last publish step is through.
 */
const noting = (
  step: Step,
  {
    name,
    outcomes,
    publishing,
    last,
  }: { name: string; outcomes: Map<string, Outcome>; publishing: boolean; last: boolean },
): Step => ({
  ...step,
  run: async () => {
    if (publishing) outcomes.set(name, "failed");
    try {
      await step.run();
    } catch (error) {
      outcomes.set(name, "failed");
      throw error;
    }
    if (last) outcomes.set(name, "success");
  },
});

/** After a failure: which packages npm has now, and which it does not. */
const sayWhereItStopped = (
  { output }: ReleaseContext,
  publishing: readonly Publishing[],
  outcomes: ReadonlyMap<string, Outcome>,
) => {
  const names = publishing.map(({ published }) => published.name);
  const on = names.filter((name) => outcomes.get(name) === "success");
  const off = names.filter((name) => outcomes.get(name) !== "success");
  output.line(`  ${paint("bold", "On npm:")} ${on.length > 0 ? on.join(", ") : "nothing yet"}`);
  output.line(`  ${paint("bold", "Not published:")} ${off.join(", ")}`);
};

/**
 * Steps run as one, shown as one line; a failure is named after the step that failed in it.
 */
const together = (label: string, steps: readonly Step[]): Step => {
  let current = label;
  return {
    get label() {
      return current;
    },
    run: async () => {
      for (const step of steps) {
        current = step.label;
        await step.run();
      }
      current = label;
    },
  };
};

/**
 * Writes the branch versions of every package, prepares them all (build, pack), publishes them back
 * to back, then always cleans up and puts every package.json back as it was: nothing is
 * committed, tagged or versioned. Shown as two lines, build then publish. False when a step failed.
 */
const publishAll = async (
  context: ReleaseContext,
  {
    plan,
    publishing,
    failed,
  }: { plan: BranchPlan; publishing: readonly Publishing[]; failed?: (error: unknown) => void },
) => {
  const originals = plan.publish
    .map(manifestFile)
    .map((file) => ({ file, text: context.files.read(file) }));
  const outcomes = new Map<string, Outcome>();
  const each = (pick: (entry: Publishing) => Step[], publishes: boolean) =>
    publishing.flatMap((entry) =>
      pick(entry).map((step, index, all) =>
        noting(step, {
          name: entry.published.name,
          outcomes,
          publishing: publishes,
          last: publishes && index === all.length - 1,
        }),
      ),
    );
  const count = plural(publishing.length, "package");
  const steps = [
    together(`build ${count}`, [
      versionStep(context, plan.publish),
      ...each(({ prepare }) => prepare, false),
    ]),
    together(
      `publish ${count}`,
      each(({ publish }) => publish, true),
    ),
  ];
  try {
    const done = await runSteps(context, steps, failed);
    if (!done) sayWhereItStopped(context, publishing, outcomes);
    return done;
  } finally {
    for (const step of publishing.flatMap(({ cleanup }) => cleanup)) {
      await step.run().catch(() => undefined);
    }
    originals.forEach(({ file, text }) => text !== null && context.files.write(file, text));
    writeTestResult(
      context,
      publishing.map(({ published: { name, version } }) => ({
        name,
        version,
        outcome: outcomes.get(name) ?? "skipped",
      })),
    );
  }
};

/** Rows padded to their widest cell, two spaces apart. */
export const padded = (rows: readonly string[][]) => {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  );
  return rows.map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join("  ")
      .trimEnd(),
  );
};

/** The plan on a runner's run page: the run's title names no package. */
const planOnRunPage = (
  context: ReleaseContext,
  { channel, publish }: BranchPlan,
  { dryRun }: { dryRun: boolean },
) =>
  writeTestPlan(context, {
    channel,
    packages: publish.map(({ unit, version }) => ({ name: unit.packageName, version })),
    dryRun,
  });

/** What a dry run shows: each package at the version it would take, and the npm tag; true. */
export const printPlan = (context: ReleaseContext, plan: BranchPlan) => {
  const { output, progress } = context;
  planOnRunPage(context, plan, { dryRun: true });
  progress.say("resting", `Would publish on ${plan.channel}, ${tagWords(plan.tag)} (dry run)`);
  const [header = "", ...rows] = padded([
    ["Package", "Version", "Install"],
    ...plan.publish.map(({ unit, version }) => [
      unit.packageName,
      version,
      `npm i ${installSpec({ name: unit.packageName, version, tag: plan.tag })}`,
    ]),
  ]);
  output.line(paint("dim", `  ${header}`));
  rows.forEach((row) => output.line(`  ${row}`));
  output.line(paint("dim", "  Nothing published."));
  return true;
};

/** `34 files  1.5 MB`, or nothing when the registry could not say. */
const contentsCell = (contents: PublishedContents | null) =>
  contents ? `${plural(contents.files, "file")}  ${size(contents.bytes)}` : "";

const printPublished = (
  { output, progress }: ReleaseContext,
  published: { entry: BranchPublished; contents: PublishedContents | null }[],
) => {
  const [first] = published;
  progress.say("happy", `${paint("green", "✓")} Published under npm tag ${first?.entry.tag ?? ""}`);
  const [header = "", ...rows] = padded([
    [
      "Package",
      "Version",
      "Install",
      ...(published.some(({ contents }) => contents) ? ["Contents"] : []),
    ],
    ...published.map(({ entry, contents }) => [
      entry.name,
      entry.version,
      installLine(entry),
      contentsCell(contents),
    ]),
  ]);
  output.line(paint("dim", `  ${header}`));
  rows.forEach((row) => output.line(`  ${row}`));
};

/**
 * The pull request's comment, from the config's template, edited each run; none without a pull
 * request. A failure is said, never undoes the publish.
 */
const commentOn = async (
  { services, output, release }: ReleaseContext,
  {
    pr,
    here,
    published,
    others,
    channel,
  }: {
    pr: OpenPr | null;
    here: Here;
    published: BranchPublished[];
    others: readonly string[];
    channel: Channel;
  },
) => {
  if (!pr) return;
  const body = (previous: string | null) =>
    branchComment({
      previous,
      sha: here.head,
      branch: here.branch,
      repository: repositoryOfPr(pr.url),
      published,
      others,
      channel,
      ...(release.testComment === undefined ? {} : { template: release.testComment }),
    });
  await services.codeHost
    .upsertComment({ on: pr, marker: BRANCH_COMMENT_MARKER, body })
    .then(() => output.line(paint("dim", `  The install lines are on #${pr.number} too.`)))
    .catch((error: unknown) =>
      output.line(
        `  ${paint("yellow", "!")} could not comment on #${pr.number}: ${reasonOf(error)}`,
      ),
    );
};

/** A test version ready to go: where it runs, its pull request if any, and what it publishes. */
export interface BranchRun {
  here: Here;
  pr: OpenPr | null;
  plan: BranchPlan;
}

/**
 * Publishes the test version, prints its install lines and keeps them on the pull request, if any.
 * A failed publish hands its error to `failed`.
 */
export const publishBranch = async (
  context: ReleaseContext,
  run: BranchRun,
  failed?: (error: unknown) => void,
) => {
  planOnRunPage(context, run.plan, { dryRun: false });
  // An expired npm token fails the publish as a 404: check the sign-in before writing a version.
  const signedIn = await signIn(context, {
    requirements: signInsOf(
      context.release,
      new Set(run.plan.publish.map(({ unit }) => unit.name)),
    ),
    again: "run shiplane again",
  });
  if (!signedIn) return false;
  // Each command's output shows only when it fails; a runner's log keeps all of it.
  const quiet = { ...context, options: { ...context.options, quiet: !context.options.ci } };
  const publishing = run.plan.publish.flatMap((candidate) =>
    publishingOf(quiet, {
      candidate,
      here: run.here,
      tag: run.plan.tag,
      channel: run.plan.channel,
    }),
  );
  if (!(await publishAll(quiet, { plan: run.plan, publishing, failed }))) return false;
  const published = publishing.map((entry) => entry.published);
  printPublished(
    context,
    await Promise.all(
      publishing.map(async (entry) => ({
        entry: entry.published,
        contents: await entry.contents(),
      })),
    ),
  );
  await commentOn(context, {
    pr: run.pr,
    here: run.here,
    published,
    others: run.plan.others,
    channel: run.plan.channel,
  });
  // The features follow it up, such as moving each issue it carries on a project board.
  await runFollowUps(
    context,
    publishing.map(({ shipped }) => shipped),
  );
  return true;
};
