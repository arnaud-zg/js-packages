import type { ReleaseTag, TagCandidate } from "../domain/tags";
import type { ReleaseContext } from "./context";
import type { Step } from "./steps";
import { releaseStepOf } from "../domain/environment";
import {
  changelogSection,
  changelogSince,
  firstRelease,
  previousTag,
  releaseTags,
  tagName,
  versionIn,
} from "../domain/tags";
import { isPrerelease } from "../domain/testVersion";
import { compareVersions } from "../domain/versions";
import { namedUnits, versionBrought } from "./readScope";
import { confirm, paint } from "./say";
import { runSteps } from "./steps";
import { moduleOf, unitPath } from "./targets";

/** Whether a unit's version goes through a step before its users get it: its notes wait for them. */
const notesWait = (context: ReleaseContext, app: string) => {
  const { release } = context;
  const unit = release.units.find(({ name }) => name === app);
  // With nothing to deploy, no step follows: its notes are the release.
  if (unit && moduleOf(context, unit)?.releaseOnly) return false;
  const flow = unit ? unitPath({ release }, unit) : release.appFlow;
  return releaseStepOf(flow) !== flow.users;
};

/**
 * The tags still missing for the versions merged release PRs brought, and the release notes of those
 * their users get at once.
 */
export const missingTags = async (context: ReleaseContext): Promise<ReleaseTag[]> => {
  const { release, services } = context;
  const [tags, notes, named] = await Promise.all([
    services.sourceControl.tags(),
    services.codeHost.releasedTags().catch(() => new Set<string>()),
    namedUnits(context),
  ]);
  const candidates = await Promise.all(
    release.units.map(async (unit): Promise<TagCandidate[]> => {
      const { name, version } = unit;
      const brought = await versionBrought(context, unit);
      // A unit a changeset names releases through its release PR, never as it stands.
      const first = !named.has(name) && firstRelease(name, version, tags, release.tagFormat);
      return brought ? [{ app: name, version, ...brought, first }] : [];
    }),
  );
  return releaseTags(candidates.flat(), tags, notes, release.tagFormat).flatMap((tag) => {
    if (!notesWait(context, tag.app)) return [tag];
    return tag.needsTag ? [{ ...tag, needsNotes: false }] : [];
  });
};

const notesFor = async ({ release, services }: ReleaseContext, tag: ReleaseTag) => {
  const unit = release.units.find(({ name }) => name === tag.app);
  const changelog = unit
    ? await services.sourceControl.fileAt(tag.sha, services.versioning.changelogFile(unit.dir))
    : null;
  return changelogSection(changelog ?? "", tag.version);
};

/** Tags each version on the commit that brought it, pushes the tags, publishes their notes. */
export const tagRelease = async (context: ReleaseContext, tags: readonly ReleaseTag[]) => {
  if (tags.length === 0) return true;
  const { output, release, services } = context;
  const names = tags.map(({ tag }) => tag).join(", ");
  const withNotes = tags.some(({ needsNotes }) => needsNotes);
  const what = withNotes ? "Tags and release notes" : "Tags";
  output.line(`  ${paint("bold", what)}  ${paint("dim", names)}`);
  if (
    !context.options.agreed &&
    !(await confirm(
      context,
      `Tag ${names}${withNotes ? " and publish their release notes" : ""}?`,
      true,
    ))
  ) {
    output.line(paint("dim", "Nothing ran."));
    return false;
  }
  const created = tags.filter(({ needsTag }) => needsTag);
  const steps: Step[] = [
    ...created.map((tag) => ({
      label: `tag ${tag.tag} on ${tag.sha.slice(0, 7)}`,
      run: async () =>
        services.sourceControl.tag(
          tag.tag,
          tag.sha,
          `${tag.tag}\n\n${await notesFor(context, tag)}`,
        ),
      // Kept here unpushed, the next run would take it for done and never push it.
      undo: {
        label: `delete the tag ${tag.tag} here`,
        run: () => services.sourceControl.deleteTag(tag.tag),
        byHand: () => [`git tag --delete ${tag.tag}`],
      },
    })),
    {
      label: "push the tags",
      // Every one, also those already here: an earlier run may have stopped before the push.
      run: () => services.sourceControl.pushTags(tags.map(({ tag }) => tag)),
      // Once on origin, a tag is the release; the next run fetches it and publishes its notes.
      kept: {
        label: `${names} ${tags.length > 1 ? "stay" : "stays"} on origin`,
        byHand: () => ["shiplane tag"],
      },
    },
    ...tags
      .filter(({ needsNotes }) => needsNotes)
      .map((tag) => ({
        label: `release notes for ${tag.tag}`,
        run: async () =>
          services.codeHost.createRelease(
            tag.tag,
            await notesFor(context, tag),
            tag.app === release.units[0]?.name,
            previousTag({
              tags: await services.sourceControl.tags(),
              unit: tag.app,
              version: tag.version,
              format: release.tagFormat,
            }) ?? undefined,
          ),
      })),
  ];
  return runSteps(context, steps);
};

/**
 * Publishes the release notes of versions tagged at an earlier step, once they go to users: all that
 * is new since the version users have. Nothing on another step, or when they are out already.
 */
export const publishNotes = async (context: ReleaseContext, scope: ReadonlySet<string>) => {
  const { release, services } = context;
  if (!release.step?.users) return true;
  const { codeHost, sourceControl, versioning } = services;
  const [tags, noted] = await Promise.all([
    sourceControl.tags(),
    codeHost.releasedTags().catch(() => new Set<string>()),
  ]);
  const steps = release.units.flatMap((unit): Step[] => {
    const { name, version, dir } = unit;
    const tag = tagName(name, version, release.tagFormat);
    if (!scope.has(name) || noted.has(tag)) return [];
    const since = release.step?.since?.get(name) ?? null;
    // Going back to a version users skipped: the newer one stays the Latest release.
    const newerOut = [...noted].some((other) => {
      const known = versionIn(other, name, release.tagFormat);
      return known !== null && !isPrerelease(known) && compareVersions(known, version) > 0;
    });
    return [
      {
        label: `release notes for ${tag}`,
        run: async () => {
          const changelog = await sourceControl.fileAt(tag, versioning.changelogFile(dir));
          const versions = [...tags].flatMap(
            (other) => versionIn(other, name, release.tagFormat) ?? [],
          );
          const notes = changelogSince(changelog ?? "", version, {
            versions,
            since: since && versionIn(since, name, release.tagFormat),
          });
          await codeHost.createRelease(
            tag,
            notes,
            name === release.units[0]?.name && !newerOut,
            since ?? undefined,
          );
        },
      },
    ];
  });
  return steps.length === 0 || runSteps(context, steps);
};
