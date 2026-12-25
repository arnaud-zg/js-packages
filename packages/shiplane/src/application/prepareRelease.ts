import type { AppBump, PlannedChangeset } from "../domain/changes";
import type { Companion } from "../domain/companions";
import type { Environment } from "../domain/environment";
import type { ForcedVersion } from "../domain/versionChoice";
import type { VersionChoice, VersionContribution } from "../ports/delivery.port";
import type { ReleaseContext } from "./context";
import { appBumps, packageBumps, splitChangesets } from "../domain/changes";
import { draggedUnits, leftBehind } from "../domain/companions";
import { namedUnits, unitRefs } from "./readScope";
import { paint } from "./say";
import { checkout, decideContext, entry, unitTarget } from "./targets";
import { unattended } from "./unattended";

export type Split = ReturnType<typeof splitChangesets>;

const NOTHING_HELD: Split = { ships: [], waits: [] };

/** A test version that is out, and the step it is on. */
export interface TestRelease {
  step: Environment;
  version: string;
}

export interface Prepared {
  /** The units the person picked. */
  scope: ReadonlySet<string>;
  /** The version the person chose over the computed one, when they did. */
  forced?: ForcedVersion;
  /** Changesets this release ships, the ones it writes included. */
  pending: number;
  /** Units the person left out: their changesets stay pending. */
  held: string[];
  /** Held units this run already released to a test step, with the version it got. */
  testReleases?: ReadonlyMap<string, TestRelease>;
  split: Split;
  bumps: AppBump[];
  /** Units the person did not pick that move anyway, with the package that drags each. */
  companions: Companion[];
  /** Packages kept at their version: units using a picked one, internal ones no picked unit uses. */
  behind: string[];
  /** Internal packages moved along: changelogs only. */
  packages: number;
  /** Changesets the release writes itself. */
  added: PlannedChangeset[];
  /** Every changeset the release versions, with the lines it ships. */
  shipped: PlannedChangeset[];
  /** What plugins add to the release PR, by unit: an EAS app's build or update. */
  contributions: Record<string, VersionContribution>;
}

/** The person's answer to a plugin's choice; the suggestion without a terminal or with --yes. */
const choose = async (context: ReleaseContext, choice: VersionChoice | undefined) => {
  if (!choice) return null;
  if (unattended(context)) return choice.suggested;
  return context.prompter.select(choice.question, choice.options, choice.suggested);
};

/**
 * What each unit's plugin adds, given the unit's bump so far: the picked ones and those going along.
 * One at a time: it may ask.
 */
const contributionsOf = async (
  context: ReleaseContext,
  scope: ReadonlySet<string>,
  bumps: readonly AppBump[],
  along: readonly Companion[],
) => {
  const at = await checkout(context);
  const contributions: Record<string, VersionContribution> = {};
  const covered = (name: string) => scope.has(name) || along.some(({ app }) => app === name);
  for (const unit of context.release.units.filter(({ name }) => covered(name))) {
    const target = unitTarget(context, { unit, environment: entry(context), ...at });
    const version = target?.module.version?.bind(target.module);
    if (!target || !version) continue;
    const { input } = target;
    const bump = bumps.find(({ app }) => app === unit.name);
    const contribute = (chosen?: string) =>
      version(decideContext(context), { ...input, bump, chosen });
    const suggested = await contribute();
    const dragged = along.find(({ app }) => app === unit.name);
    // Its question names an app the person did not pick: say why it ships first.
    if (dragged && suggested.choice && !unattended(context) && !context.options.agreed) {
      context.output.line(
        `  ${paint(["bold", "yellow"], "!")} ${paint("bold", `${unit.name} is not picked but ships too:`)} ${paint("dim", dragged.why)}`,
      );
    }
    // The last step ships what was tested, as the platform suggests: nothing to pick.
    const chosen = context.options.agreed ? null : await choose(context, suggested.choice);
    contributions[unit.name] =
      chosen && chosen !== suggested.choice?.suggested ? await contribute(chosen) : suggested;
  }
  return contributions;
};

/** What a release PR covering `scope` would version, computed without writing anything. */
export const prepareRelease = async (
  context: ReleaseContext,
  scope: ReadonlySet<string>,
  forced?: ForcedVersion,
): Promise<Prepared> => {
  const { release, services } = context;
  const refs = unitRefs(release.units);
  const [dependencies, named, base, pendingFiles, fixed] = await Promise.all([
    services.versioning.dependencies(),
    namedUnits(context),
    services.versioning.plan([], []),
    services.versioning.pending(),
    services.versioning.fixedGroups?.() ?? [],
  ]);
  const held = [...named].filter((app) => !scope.has(app));
  const split = held.length > 0 ? splitChangesets(base.changesets, held, refs) : NOTHING_HELD;
  const own = forced ? [forced.changeset] : [];
  const ceiling = forced?.level;
  const moved =
    held.length > 0 || forced ? await services.versioning.plan(own, split.waits, ceiling) : base;
  const behind = leftBehind(moved, dependencies, refs, { scope, fixed });
  const picked =
    behind.length > 0 ? await services.versioning.plan(own, split.waits, ceiling, behind) : moved;
  const contributions = await contributionsOf(
    context,
    scope,
    appBumps(picked, dependencies, refs),
    draggedUnits(picked, dependencies, refs, scope),
  );
  const added = [
    ...own,
    ...Object.values(contributions).flatMap((contribution) => contribution.added),
  ];
  const plan =
    added.length > own.length
      ? await services.versioning.plan(added, split.waits, ceiling, behind)
      : picked;
  // changesets lists every change, those of the packages it leaves behind included.
  const goes = ({ releases }: PlannedChangeset) =>
    releases.length === 0 || releases.some(({ name }) => !behind.includes(name));
  const [listed, count] =
    held.length > 0 ? [split.ships, split.ships.length] : [base.changesets, pendingFiles.length];
  const waiting = listed.filter((change) => !goes(change)).length;
  return {
    scope,
    forced,
    pending: count - waiting + added.length,
    held,
    split,
    bumps: appBumps(plan, dependencies, refs),
    companions: draggedUnits(plan, dependencies, refs, scope),
    behind,
    packages: packageBumps(plan, refs),
    added,
    shipped: plan.changesets.filter(goes),
    contributions,
  };
};
