import type { AppBump } from "../domain/changes";
import type { OpenPr, ReleaseOnly } from "../domain/releasePr";
import type { ReleaseContext } from "./context";
import type { Prepared } from "./prepareRelease";
import { releaseSource } from "../domain/governance";
import {
  mainBumps,
  releaseBranchName,
  releaseCommitBody,
  releasePrBody,
  releaseTitle,
  titleFits,
} from "../domain/releasePr";
import { plural } from "../domain/words";
import { chooseVersion } from "./chooseVersion";
import { fail, hostLabel, listed, paint } from "./say";
import { openPrSteps } from "./steps";
import { destination, entry, environmentLabel, moduleOf } from "./targets";

/** What happens to a unit once the release PR merges: its module ships the version. */
const shipsOnMerge =
  (context: ReleaseContext, { contributions, companions }: Prepared) =>
  (bump: AppBump) => {
    const contributed = contributions[bump.app]?.onMerge;
    if (contributed) return contributed;
    const unit = context.release.units.find(({ name }) => name === bump.app);
    const along = companions.find(({ app }) => app === bump.app);
    const reason = along
      ? ` (not picked: ${along.why})`
      : bump.movedWith.length > 0
        ? ` (moved with ${bump.movedWith.join(", ")})`
        : "";
    return `Ship ${destination(context, [bump.app], entry(context))} with ${(unit && moduleOf(context, unit)?.provider) ?? "its target"}${reason}`;
  };

/** Where a release sends what it moves. */
const whereTo = (context: ReleaseContext, { bumps }: Prepared) =>
  destination(
    context,
    bumps.map(({ app }) => app),
    entry(context),
  );

/** Units going out unpicked, each with the package that takes it along. */
const printCompanions = ({ output, release }: ReleaseContext, { companions, split }: Prepared) => {
  if (companions.length === 0) return;
  const names = companions.map(({ app }) => app);
  const verb = names.length === 1 ? "is not picked but ships too" : "are not picked but ship too";
  output.line(`  ${paint(["bold", "yellow"], "!")} ${paint("bold", `${listed(names)} ${verb}:`)}`);
  companions.forEach(({ app, version, why }) => {
    const packageName = release.units.find(({ name }) => name === app)?.packageName;
    const waiting = split.waits.filter(({ releases }) =>
      releases.some(({ name }) => name === packageName),
    ).length;
    const own = waiting > 0 ? ` · picking it ships its ${plural(waiting, "changeset")} too` : "";
    output.line(`      ${app.padEnd(11)}${version.padEnd(20)}${paint("dim", `${why}${own}`)}`);
  });
  output.line();
};

/** The table a person reads before anything is written: each unit, its move, what ships. */
export const printSummary = (context: ReleaseContext, prepared: Prepared) => {
  const { output, release } = context;
  const { bumps, packages, pending, held, contributions, companions, testReleases } = prepared;
  const dot = paint("dim", "·");
  const stays = held.filter((app) => !bumps.some((bump) => bump.app === app));
  const waiting = stays.filter((app) => !testReleases?.has(app));
  const onSteps = new Map<string, number>();
  stays.forEach((app) => {
    const step = testReleases?.get(app)?.step;
    if (step !== undefined) onSteps.set(step, (onSteps.get(step) ?? 0) + 1);
  });
  const heldLabel = [
    ...[...onSteps].map(([step, count]) => `${count} released to ${step}`),
    ...(waiting.length > 0 ? [`${waiting.join(", ")} held`] : []),
  ]
    .map((label) => `  ${dot}  ${label}`)
    .join("");
  const moving = bumps.map(({ app }) => app);
  output.line();
  output.line(
    `  ${paint("bold", "Release")}  ${dot}  ${environmentLabel(context, moving, entry(context))}  ${dot}  ${plural(pending, "changeset")}${heldLabel}`,
  );
  output.line();
  // The unit column fits the longest name, as status does.
  const width = Math.max(13, ...release.units.map(({ name }) => name.length)) + 2;
  output.line(
    paint(
      "dim",
      `  ${"Unit".padEnd(width)}${"Version".padEnd(20)}Ships ${destination(context, moving, entry(context))}`,
    ),
  );
  release.units.forEach((unit) => {
    const bump = bumps.find(({ app }) => app === unit.name);
    const version = bump ? `${bump.from} → ${bump.to}` : unit.version;
    const ships = (() => {
      const tested = testReleases?.get(unit.name);
      if (tested && !bump)
        return `${paint("green", `✓ ${tested.version} released to ${tested.step}`)}${paint("dim", ", not in this release")}`;
      if (held.includes(unit.name) && !bump)
        return paint("yellow", "⏸ held, its changesets stay pending");
      const along = companions.some(({ app }) => app === unit.name)
        ? paint("yellow", "  not picked, goes along")
        : "";
      const contributed = contributions[unit.name]?.summary;
      if (contributed && contributed.length > 0)
        return `${contributed.join(`\n  ${" ".repeat(width + 20)}`)}${along}`;
      if (!bump) return paint("dim", "– nothing changed");
      return `${paint("green", "↑ ship")}  ${paint("dim", moduleOf(context, unit)?.provider ?? "")}${along}`;
    })();
    output.line(`  ${unit.name.padEnd(width)}${version.padEnd(20)}${ships}`);
  });
  if (packages > 0) {
    output.line(
      `  ${"packages".padEnd(width)}${`${packages} bumped`.padEnd(20)}${paint("dim", "changelogs only, nothing published")}`,
    );
  }
  output.line();
  printCompanions(context, prepared);
};

/** Says what a plugin refuses in `prepared`; true when something does. */
const refused = (context: ReleaseContext, { contributions }: Prepared) => {
  const blocked = Object.values(contributions).find((entry) => entry.blocked)?.blocked;
  if (blocked) fail(context, blocked.title, blocked.detail, blocked.commands);
  return Boolean(blocked);
};

/** Whether this checkout may open a release PR: the default branch, up to date, all committed. */
export const mayVersion = async (context: ReleaseContext): Promise<boolean> => {
  const { services } = context;
  const defaultBranch = await services.sourceControl.defaultBranch();
  const source = releaseSource("build", entry(context), await services.sourceControl.position(), {
    flow: context.release.appFlow,
    defaultBranch,
  });
  if (!source.allowed) {
    fail(
      context,
      source.why === "not-main" ? `Not from ${defaultBranch}` : `${defaultBranch} is behind origin`,
      "a release versions what is merged.",
      [`git switch ${defaultBranch}`, "git pull", "shiplane"],
    );
    return false;
  }
  if (!(await services.sourceControl.isClean())) {
    fail(
      context,
      "Uncommitted changes",
      "commit or stash them first, the release PR commits every change.",
    );
    return false;
  }
  return true;
};

/**
 * Versions what `prepared` covers on one branch from the default branch, opens its PR, and goes
 * back to it.
 * Null, with what to do, when it must not run.
 */
export const openReleasePr = async (
  context: ReleaseContext,
  prepared: Prepared,
  /** Release PRs this one takes the place of, named at the top of its description. */
  replaces: readonly OpenPr[] = [],
): Promise<OpenPr[] | null> => {
  const { output, services, clock } = context;
  printSummary(context, prepared);
  if (refused(context, prepared)) return null;
  const defaultBranch = await services.sourceControl.defaultBranch();
  if (!(await mayVersion(context))) return null;
  const planned = [
    context.release.flow.autoMerge
      ? `Open the release PR, then merge it once ${hostLabel(context)} allows it`
      : "Open the release PR, then wait for you to squash merge it",
    context.release.step?.users === false
      ? "Tag each version"
      : "Tag each version and publish its release notes",
    ...Object.values(prepared.contributions).flatMap(({ step }) => (step ? [step] : [])),
  ];
  output.line(paint("dim", "  Steps"));
  planned.forEach((step, index) => output.line(`  ${index + 1}. ${step}`));
  output.line();
  const chosen = await chooseVersion(context, prepared, whereTo(context, prepared));
  if (!chosen) {
    output.line(paint("dim", "Nothing ran."));
    return null;
  }
  // A forced version can change what a plugin decides.
  if (refused(context, chosen)) return null;
  const branch = releaseBranchName(clock.now());
  const pr = await openOne(context, chosen, { branch, from: defaultBranch, replaces });
  return pr ? [pr] : null;
};

/** A unit nothing deploys or builds, whose plugin adds nothing to say on merge: a package. */
const releaseOnlyIn =
  (context: ReleaseContext, { contributions }: Prepared): ReleaseOnly =>
  (app) => {
    const unit = context.release.units.find(({ name }) => name === app);
    if (!unit || contributions[app]?.onMerge) return false;
    return moduleOf(context, unit)?.releaseOnly === true;
  };

/** The line a release PR opens with when it takes the place of release PRs main moved past. */
const replacedLine = (replaces: readonly OpenPr[]) =>
  replaces.length === 0
    ? ""
    : `Replaces ${listed(replaces.map(({ number }) => `#${number}`))}, which went out of date when main moved.\n\n`;

/** Versions `prepared` on `branch` from the default branch, opens its PR, and goes back to it. */
const openOne = async (
  context: ReleaseContext,
  prepared: Prepared,
  { branch, from, replaces }: { branch: string; from: string; replaces: readonly OpenPr[] },
): Promise<OpenPr | null> => {
  const { services } = context;
  const releaseOnly = releaseOnlyIn(context, prepared);
  const packages = new Map(context.release.units.map((unit) => [unit.name, unit.packageName]));
  const fixed = (await services.versioning.fixedGroups?.()) ?? [];
  const title = releaseTitle(
    mainBumps(prepared.bumps, fixed, (app) => packages.get(app)),
    releaseOnly,
  );
  // Only one unit whose own name outgrows commitlint's 100 characters still skips the hooks.
  const skipHooks = !titleFits(title);
  return openPrSteps(context, {
    branch,
    from,
    label: "open the release pull request",
    title,
    body:
      replacedLine(replaces) +
      releasePrBody(
        prepared.bumps,
        shipsOnMerge(context, prepared),
        whereTo(context, prepared),
        releaseOnly,
        context.release.flow.autoMerge,
      ),
    work: [
      {
        label: "versions and changelogs",
        run: () =>
          services.versioning.apply(
            prepared.added,
            prepared.split.waits,
            prepared.forced?.level,
            prepared.behind,
          ),
      },
      ...Object.values(prepared.contributions).flatMap(({ writes }) => writes),
      {
        label: `commit "${title}"`,
        run: async () =>
          services.sourceControl.commit(
            await services.sourceControl.changedFiles(),
            title,
            releaseCommitBody(prepared.bumps) || undefined,
            { skipHooks },
          ),
      },
    ],
  });
};
