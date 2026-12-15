import type { DeployPath } from "../domain/deploys";
import type { Tried } from "../domain/tryComment";
import type { Job } from "../ports/delivery.port";
import type { ReleaseContext } from "./context";
import type { Step } from "./steps";
import type { Place } from "./tries";
import { branchVersion } from "../domain/branchName";
import { destinationOf } from "../domain/deploys";
import { TRY } from "../domain/releasePath";
import { repositoryOfPr, TRY_COMMENT_MARKER, tryComment } from "../domain/tryComment";
import { ago } from "../domain/words";
import { atTry } from "./atStep";
import { buildingIfNeeded } from "./buildIfNeeded";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { pickUnits } from "./pickUnits";
import { publishRoute } from "./publishRoute";
import { signIn, signInsOf } from "./requirements";
import { confirm, fail, listed, paint, reasonOf } from "./say";
import { sayRerun } from "./shipSteps";
import { runSteps } from "./steps";
import {
  commandLine,
  decideContext,
  detailsOf,
  dispatchShip,
  isRegistry,
  runHere,
  shipPlanOf,
} from "./targets";
import { plannedUnits, writeVersions } from "./testVersions";
import { jobsAt, nameOfTry, offerCleaning, placesOf, readTries } from "./tries";
import { unattended } from "./unattended";

const AGAIN = "pnpm shiplane try";

export interface TryOptions {
  /** Only these units, of those with a pending changeset. */
  units?: readonly string[];
  via?: DeployPath;
  /** Say what would go where, and run nothing. */
  dryRun?: boolean;
}

interface Here {
  branch: string;
  head: string;
  defaultBranch: string;
}

const whereHere = async ({ services }: ReleaseContext): Promise<Here> => {
  const [{ branch, head }, defaultBranch] = await Promise.all([
    services.sourceControl.position(),
    services.sourceControl.defaultBranch(),
  ]);
  return { branch, head, defaultBranch };
};

const nothing = ({ output }: ReleaseContext) => {
  output.line(paint("dim", "  Nothing shipped."));
  return true;
};

/** `npm i sdk@feat-login` for a package, its address for an app. */
const gets = (trying: ReleaseContext, { unit, module, input, target }: Place, exact = false) =>
  isRegistry(trying, unit)
    ? `npm i ${module.publishedName?.(decideContext(trying), input) ?? unit.packageName}@${exact ? unit.version : (input.distTag ?? unit.version)}`
    : (target.url ?? target.name);

/** The units to try: asked when there are several, each with where it goes. Null when cancelled. */
const choose = async (
  context: ReleaseContext,
  trying: ReleaseContext,
  places: readonly Place[],
): Promise<Place[] | null> => {
  const [only] = places;
  const now = context.clock.now();
  if (unattended(context)) {
    // Another branch's try is somebody's work: only a person agrees to replace it.
    places
      .filter(({ replaces }) => replaces)
      .forEach(({ unit, target, replaces }) =>
        context.output.line(
          `  ${paint("yellow", "!")} ${unit.name} left out: ${target.name} runs ${replaces?.branch ?? ""}, and a person agrees to replace it.`,
        ),
      );
    return places.filter(({ replaces }) => !replaces);
  }
  if (places.length === 1 && only) {
    const { replaces, input, target } = only;
    if (!replaces) return [only];
    const since = ago(new Date(replaces.at), now);
    const agreed = await context.prompter.confirm(
      `${target.name} runs ${replaces.branch}, from ${since}. Replace it with ${input.trying ?? ""}?`,
      true,
    );
    return agreed ? [only] : null;
  }
  const hint = ({ unit, input, target, module, replaces }: Place) => {
    const where = isRegistry(trying, unit)
      ? `${module.provider}, tag ${input.distTag ?? ""}`
      : module.tries === "own"
        ? "its own address"
        : target.name;
    return replaces
      ? `${where}, replaces ${replaces.branch} from ${ago(new Date(replaces.at), now)}`
      : where;
  };
  const picked = await pickUnits(
    context,
    "What do you want to try?",
    places.map((place) => ({
      app: place.unit.name,
      pending: true,
      kind: "to try",
      hint: hint(place),
    })),
    places.map(({ unit }) => unit.name),
  );
  if (picked === null || picked.length === 0) return null;
  return places.filter(({ unit }) => picked.includes(unit.name));
};

/** The branch on origin as it is here: a record names its commit, so the host must hold it. */
const isPushed = async (context: ReleaseContext, { branch, head }: Here) => {
  const { sourceControl } = context.services;
  if (!sourceControl.pushedHead || (await sourceControl.pushedHead(branch)) === head) return true;
  if (!(await confirm(context, `${branch} is not pushed as it is here. Push it?`, true))) {
    fail(context, `${branch} is not pushed`, "each try is recorded on its commit.", [
      `git push -u origin ${branch}`,
    ]);
    return false;
  }
  return runSteps(context, [{ label: `push ${branch}`, run: () => sourceControl.push(branch) }]);
};

/** The pull request's one comment, with what is live. Its failure is said, the tries stay up. */
const comment = async (context: ReleaseContext, here: Here, tried: readonly Tried[]) => {
  const { codeHost } = context.services;
  const temporary = "Temporary: it can't be promoted.";
  let posted = "";
  try {
    const pr = await codeHost.prForBranch(here.branch);
    if (pr) {
      await codeHost.upsertComment({
        on: pr,
        marker: TRY_COMMENT_MARKER,
        body: (previous) =>
          tryComment({
            sha: here.head,
            branch: here.branch,
            repository: repositoryOfPr(pr.url),
            tried,
            previous,
          }),
      });
      posted = `Posted on PR #${pr.number}. `;
    }
  } catch (error) {
    context.output.line(
      `  ${paint("yellow", "!")} Could not comment on the pull request: ${reasonOf(error)}`,
    );
  }
  context.output.line(paint("dim", `  ${posted}${temporary}`));
};

/** Runs every place's jobs from this checkout: all build first, then each goes out. */
const shipHere = async (
  context: ReleaseContext,
  trying: ReleaseContext,
  { here, places }: { here: Here; places: readonly Place[] },
): Promise<boolean> => {
  const names = new Set(places.map(({ unit }) => unit.name));
  const ready =
    (await signIn(trying, { requirements: signInsOf(context.release, names), again: AGAIN })) &&
    (await checkEnvBeforeDeploy(trying, {
      environment: TRY,
      units: places.map(({ unit }) => unit),
    }));
  if (!ready) return false;
  const quiet = { ...trying, options: { ...trying.options, quiet: !trying.options.ci } };
  const live: Place[] = [];
  const planned = places.map((place) => {
    const { unit, module, input, tag } = place;
    const jobs = jobsAt(trying, place);
    const record = {
      ref: here.head,
      environment: TRY,
      provider: module.provider,
      details: detailsOf(trying, module, input, { via: "local", jobs, branch: here.branch }),
    };
    const run = (job: Job) => () => runHere(quiet, job, record);
    const build = buildingIfNeeded(quiet, { unit, tag, jobs });
    const last = jobs.length - 1;
    return {
      prepare: [
        ...(build ? [build] : []),
        ...jobs.flatMap(({ before }): Step[] =>
          before?.length ? [{ label: `pack ${tag}`, run: run({ label: tag, local: before }) }] : [],
        ),
      ],
      ship: jobs.map((job, index): Step => ({
        label: job.label,
        run: async () => {
          await run({ ...job, before: [], cleanup: [], record: index === last })();
          if (index === last) live.push(place);
        },
      })),
      cleanup: jobs.flatMap(({ cleanup }) =>
        cleanup?.length ? [run({ label: tag, local: [], cleanup })] : [],
      ),
    };
  });
  const restore = writeVersions(
    context,
    places.map(({ unit }) => unit),
  );
  let done = false;
  let failure: unknown;
  try {
    done = await runSteps(
      quiet,
      [...planned.flatMap(({ prepare }) => prepare), ...planned.flatMap(({ ship }) => ship)],
      (error) => {
        failure = error;
      },
    );
  } finally {
    for (const clean of planned.flatMap(({ cleanup }) => cleanup)) {
      await clean().catch(() => undefined);
    }
    restore();
  }
  if (!done) sayRerun(context, AGAIN, failure);
  live.forEach((place) => {
    const name = isRegistry(trying, place.unit) ? place.tag : place.unit.name;
    context.output.line(
      `  ${paint("green", "✓")} ${name} is live      ${paint("cyan", gets(trying, place))}`,
    );
  });
  if (live.length > 0) {
    const tried = live.map((place): Tried => ({
      name: place.unit.name,
      version: place.unit.version,
      ...(isRegistry(trying, place.unit)
        ? { install: gets(trying, place, true) }
        : { url: place.target.url, where: place.target.name }),
    }));
    await comment(context, here, tried);
  }
  return done;
};

/** Starts one run per platform, on the branch itself: each has its own secrets. */
const shipOnPipeline = async (
  trying: ReleaseContext,
  { here, places }: { here: Here; places: readonly Place[] },
) => {
  const providers = [...new Set(places.map(({ module }) => module.provider))];
  const { shipWorkflow } = trying.services.ciPipeline;
  const done = await runSteps(
    trying,
    providers.map((provider) => {
      const going = places.filter(({ module }) => module.provider === provider);
      const destination = destinationOf(provider, TRY);
      return {
        label: `start ${shipWorkflow} on ${here.branch}, to ${destination}`,
        run: () =>
          dispatchShip(trying, {
            ref: here.branch,
            destination,
            direct: true,
            records: going.map((place) => ({
              ref: here.head,
              environment: TRY,
              provider,
              details: detailsOf(trying, place.module, place.input, {
                via: "ci",
                jobs: jobsAt(trying, place),
                branch: here.branch,
              }),
            })),
          }),
      };
    }),
  );
  if (!done) return false;
  places.forEach((place) =>
    trying.output.line(
      `  ${paint("green", "✓")} ${place.tag} is on its way      ${paint("cyan", gets(trying, place))}`,
    ),
  );
  return true;
};

const rehearse = (trying: ReleaseContext, places: readonly Place[]) => {
  const { output } = trying;
  places.forEach((place) => {
    const { module, input, tag } = place;
    const { where } = shipPlanOf(trying, module, input);
    const jobs = jobsAt(trying, place);
    output.line(`  ${tag} would go to ${where}`);
    jobs
      .flatMap(({ before = [], local }) => [...before, ...local])
      .forEach((command) => output.line(paint("dim", `    ${commandLine(command)}`)));
  });
  output.line(paint("dim", "  Nothing shipped."));
  return true;
};

/**
 * `shiplane try`: a temporary version of this branch, outside the release path. It has no tag and
 * no release PR, its changesets stay pending, and no promote ever takes it.
 */
export const tryBranch = async (
  context: ReleaseContext,
  { units: names = [], via, dryRun = false }: TryOptions = {},
): Promise<boolean> => {
  const { release, services, output, options } = context;
  const known = release.units.map(({ name }) => name);
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    fail(context, `No unit called ${listed(unknown)}`, `known: ${known.join(", ")}`);
    return false;
  }
  if (!dryRun && !(await services.sourceControl.isClean())) {
    fail(context, "Uncommitted changes", "commit them first: a try ships the commit you are on.");
    return false;
  }
  const here = await whereHere(context);
  const read = await readTries(context);
  const live = dryRun || options.ci ? read : await offerCleaning(context, read, here.branch);
  const planned = (await plannedUnits(context)).filter(
    ({ unit }) => names.length === 0 || names.includes(unit.name),
  );
  if (planned.length === 0) {
    context.progress.say(
      "resting",
      `Nothing to try: ${names.length > 0 ? `${listed(names)} has` : "there is"} no pending changeset. Add one with ${services.versioning.nextChange}`,
    );
    return true;
  }
  const name = nameOfTry(context, here.branch, here.defaultBranch);
  const versions = new Map(
    planned.map(({ unit, next }) => [
      unit.name,
      branchVersion({ current: next, branch: name, sha: here.head }),
    ]),
  );
  const trying = atTry(context, name, versions);
  const { places, leftOut } = await placesOf(context, {
    trying,
    units: [...versions.keys()],
    branch: here.branch,
    live,
  });
  leftOut.forEach((entry) => output.line(paint("dim", `  ${entry.name} left out: ${entry.why}`)));
  if (places.length === 0) {
    fail(context, "Nothing to try", "no unit with a pending changeset has a place for a branch.");
    return false;
  }
  if (dryRun) return rehearse(trying, places);
  // On a runner, the machine that started it asked already.
  const picked = options.ci ? places : await choose(context, trying, places);
  if (picked === null) return nothing(context);
  if (picked.length === 0) return false;
  if (options.ci) return shipHere(context, trying, { here, places: picked });
  if (unattended(context) && !options.yes) {
    output.line(paint("yellow", "Not a terminal: pass --yes to run it."));
    return false;
  }
  if (!(await isPushed(context, here))) return false;
  const route = await publishRoute(context, {
    environment: [...new Set(picked.map(({ module }) => destinationOf(module.provider, TRY)))],
    ref: here.branch,
    head: here.head,
    what: listed(picked.map(({ unit }) => unit.name)),
    via,
  });
  if (route === "refused") return false;
  if (route === null) return nothing(context);
  return route === "ci"
    ? shipOnPipeline(trying, { here, places: picked })
    : shipHere(context, trying, { here, places: picked });
};
