import type { SavedDeploy } from "../domain/deployRecord";
import type { Environment } from "../domain/environment";
import type { ReleaseUnit } from "../domain/unit";
import type { Deploy, DeployOutcome } from "../ports/code-host.port";
import type { ReleaseContext } from "./context";
import { recordedNames } from "../domain/deploys";
import { versionIn } from "../domain/tags";
import { ago } from "../domain/words";
import { ciLabel } from "./askPath";
import { atStep } from "./atStep";
import { fail, hostLabel, paint, reasonOf } from "./say";
import { checkout, decideContext, flowOf, moduleOf, unitPath, unitTarget } from "./targets";

/** How long the CI pipeline may take to list a run it was just asked for. */
const LISTED_WITHIN_MS = 2 * 60 * 1000;

/** How long the commands that upload a version for approval may still be running after its record opened. */
const UPLOADING_WITHIN_MS = 10 * 60 * 1000;

/** How long a version may wait for a person before its wait is flagged. */
const LONG_WAIT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What an unfinished record turned out to be, once its platform and its run were asked. `waiting`: the
 * platform holds the upload, only a person's approval is left. `refused`: the platform no longer holds
 * the upload a person had to approve.
 */
export type Finding =
  "deployed" | "waiting" | "running" | "failed" | "refused" | "absent" | "unknown";

/** One record left in progress, what it turned out to be, and how it was closed when it was. */
export interface Settled {
  unit: ReleaseUnit;
  saved: SavedDeploy;
  environment: Environment;
  finding: Finding;
  outcome?: DeployOutcome;
  /** Read only: how the record would close, left for a command that writes. */
  behind?: DeployOutcome;
}

/** How a settled record is said; the default says it under the step, as a ship does. */
export type SaySettled = (context: ReleaseContext, entry: Settled) => void;

export interface SettleOptions {
  /** Ask the person about a record nobody can tell; without it, such a record is only said. */
  ask?: boolean;
  say?: SaySettled;
  /** False to read only: the deploys come back as they turned out, and nothing is closed. */
  write?: boolean;
}

/** The records could not be read: what each step runs is unknown, so nothing may ship. */
export class RecordsUnreadable extends Error {}

/** The deploys of these destinations, or an error that says nothing ships without them. */
export const readDeploys = async (
  context: ReleaseContext,
  destinations: readonly Environment[],
): Promise<Deploy[]> => {
  try {
    return await context.services.codeHost.deployments(destinations);
  } catch (error) {
    throw new RecordsUnreadable(
      `Can't read ${hostLabel(context)} deployments, so it can't tell what ${destinations.length === 1 ? (destinations[0] ?? "") : "each environment"} runs. Nothing shipped: ${reasonOf(error)}`,
    );
  }
};

/** The version a record shipped for a unit, or null when it is another unit's. */
export const versionOf = (
  { details, ref }: Pick<SavedDeploy, "details" | "ref">,
  unit: string,
  tagFormat: string,
) => (details ? (details.unit === unit ? details.version : null) : versionIn(ref, unit, tagFormat));

/** Whether a unit's version is still on its way to a step, and only its platform or a run can end it. */
export const isShipping = (
  { release }: ReleaseContext,
  deploys: readonly Deploy[],
  { unit, names }: { unit: ReleaseUnit; names: readonly string[] },
) =>
  deploys.some(
    ({ saved }) =>
      saved?.status === "in-progress" &&
      !saved.details?.awaits &&
      names.includes(saved.destination) &&
      versionOf(saved, unit.name, release.tagFormat) === unit.version,
  );

/** How the CI run of a record ended, from the run it links, or from those started since. */
const askPipeline = async (
  { services, clock }: ReleaseContext,
  { logUrl, at }: SavedDeploy,
): Promise<Finding> => {
  const { runAt, runDetail, startedRuns, shipWorkflow } = services.ciPipeline;
  if (!runDetail) return "unknown";
  const linked = logUrl === undefined ? undefined : runAt?.(logUrl);
  if (linked) {
    const { state } = await runDetail(linked);
    if (state === "running") return "running";
    // The run closes its record itself: one that ended without doing so was stopped on the way.
    return state === "succeeded" ? "deployed" : "failed";
  }
  if (!startedRuns) return "unknown";
  const runs = await startedRuns(shipWorkflow, new Date(at));
  const states = await Promise.all(runs.map(async (run) => (await runDetail(run)).state));
  // No run took the record over yet: one still going may be about to.
  if (states.includes("running")) return "running";
  return clock.now().getTime() - new Date(at).getTime() < LISTED_WITHIN_MS ? "running" : "failed";
};

/** What the unit's own platform says: npm, EAS. "unknown" when it has none to ask, or it cannot say. */
export const askPlatform = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  { version, environment }: { version: string; environment: Environment },
): Promise<Finding> => {
  // The platform is asked as the step that ships there asks it.
  const at = context.release.step === undefined ? atStep(context, environment) : context;
  const target = unitTarget(at, {
    unit: { ...unit, version },
    environment,
    ...(await checkout(context)),
  });
  if (!target) return "unknown";
  const { progress, live } = target.module;
  if (progress) return progress(decideContext(at), target.input);
  if (!live) return "unknown";
  return (await live(decideContext(at), target.input)) ? "deployed" : "absent";
};

const isWithin = ({ clock }: ReleaseContext, { at }: SavedDeploy, ms: number) =>
  clock.now().getTime() - new Date(at).getTime() < ms;

/**
 * What an upload a person approves turned out to be, when its platform is sure it does not hold it:
 * only the platform can, so it is gone, unless the run or the command uploading it is still at it.
 */
const uploadFinding = async (
  context: ReleaseContext,
  saved: SavedDeploy,
  onPipeline: boolean,
): Promise<Finding> => {
  const run = onPipeline ? await askPipeline(context, saved) : "unknown";
  if (run === "running" || run === "failed") return run;
  // Its run uploaded it, or enough time passed for a command here to have: refused since.
  const uploading = run !== "deployed" && isWithin(context, saved, UPLOADING_WITHIN_MS);
  return uploading ? "running" : "refused";
};

const findingOf = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  saved: SavedDeploy,
  at: { version: string; environment: Environment },
): Promise<Finding> => {
  try {
    const platform = await askPlatform(context, unit, at);
    const awaits = saved.details?.awaits !== undefined;
    if (platform === "deployed" || platform === "failed") return platform;
    // The platform holds the upload: only its approval is left.
    if (platform === "running") return awaits ? "waiting" : "running";
    const onPipeline = saved.details?.via === "ci" || saved.logUrl !== undefined;
    if (awaits) {
      // A platform that cannot list what it holds leaves the upload waiting, as before.
      return platform === "unknown" ? "running" : uploadFinding(context, saved, onPipeline);
    }
    // A command here closes its own record, even when stopped: one still open was killed, or runs in
    // another terminal right now. Its platform only says the version is not there.
    if (platform === "absent" && !onPipeline) return "absent";
    const run = onPipeline ? await askPipeline(context, saved) : "unknown";
    // The platform has the last word on a run that ended: npm says what it holds.
    return platform !== "unknown" && run !== "running" ? "failed" : run;
  } catch {
    return "unknown";
  }
};

/** Why a record cannot be told, as a person reads it. */
const whatOf = (context: ReleaseContext, { unit, saved, finding }: Settled) => {
  const { services, clock } = context;
  const provider = moduleOf(context, unit)?.provider ?? "its platform";
  const since = ago(new Date(saved.at), clock.now());
  if (finding === "absent") {
    return `${saved.ref} started on this machine ${since}, and ${provider} does not have it.`;
  }
  const where =
    saved.details?.via === "ci" ? `on ${ciLabel(services.ciPipeline)}` : "on this machine";
  return `${saved.ref} was cut off ${where} ${since}, and ${provider} can't say if it finished.`;
};

/** The person says whether a ship from this machine still runs; null when there is nobody to ask. */
const askStillShipping = async (
  context: ReleaseContext,
  entry: Settled,
): Promise<Finding | null> => {
  const { output, prompter } = context;
  const what = whatOf(context, entry);
  if (!prompter.interactive) {
    fail(context, `Is ${entry.saved.ref} still shipping?`, what, ["shiplane"]);
    return null;
  }
  output.line(`  ${paint("yellow", "?")} ${what}`);
  return prompter.select(
    `Is ${entry.saved.ref} still shipping, such as in another terminal?`,
    [
      { value: "running" as const, label: "Yes, leave it" },
      { value: "failed" as const, label: "No, ship the same version again" },
    ],
    "running",
  );
};

/** The person says whether a ship nobody can check went through; null when there is nobody to ask. */
const askPerson = async (context: ReleaseContext, entry: Settled): Promise<Finding | null> => {
  const { output, prompter } = context;
  const what = whatOf(context, entry);
  if (!prompter.interactive) {
    fail(context, `Is ${entry.saved.ref} running on ${entry.environment}?`, what, ["shiplane"]);
    return null;
  }
  output.line(`  ${paint("yellow", "?")} ${what}`);
  return prompter.select(
    `Is it running on ${entry.environment}?`,
    [
      { value: "failed" as const, label: "No, ship the same version again" },
      { value: "deployed" as const, label: "Yes, mark it done" },
    ],
    "failed",
  );
};

/** The person's word on a record nobody can tell; null when there is nobody to ask. */
const askIfNeeded = (context: ReleaseContext, entry: Settled) =>
  entry.finding === "unknown"
    ? askPerson(context, entry)
    : entry.finding === "absent"
      ? askStillShipping(context, entry)
      : Promise.resolve(entry.finding);

/** An upload the platform cannot vouch for: the person may know it was refused. Never answered by --yes. */
const confirmRefused = (context: ReleaseContext, { saved, finding }: Settled) =>
  finding === "running" &&
  saved.details?.awaits !== undefined &&
  context.prompter.interactive &&
  !context.options.yes &&
  context.prompter.confirm(`Was ${saved.ref} refused? Ship it again`, false);

const OUTCOMES: Partial<Record<Finding, DeployOutcome>> = {
  deployed: "success",
  failed: "failure",
  refused: "failure",
};

const waitsLong = ({ clock }: ReleaseContext, { at }: SavedDeploy) =>
  clock.now().getTime() - new Date(at).getTime() > LONG_WAIT_MS;

/** One line on a settled record, as a person reads it: its mark, what it is, how long it waited. */
export const lineOf = (context: ReleaseContext, entry: Settled): string => {
  const { finding, saved, environment, unit } = entry;
  const { ref, at, details } = saved;
  const since = ago(new Date(at), context.clock.now());
  const long = waitsLong(context, saved);
  const provider = moduleOf(context, unit)?.provider ?? "its platform";
  const lines: Record<Finding, () => string> = {
    deployed: () => `${paint("green", "✓")} ${ref} is on ${environment}`,
    waiting: () =>
      `${long ? paint("yellow", "!") : paint("green", "✓")} ${ref} is uploaded: ${details?.awaits ?? ""}  ${paint("dim", since)}`,
    running: () =>
      details?.awaits
        ? `${long ? paint("yellow", "!") : paint("dim", "○")} ${ref} waits for you: ${details.awaits}  ${paint("dim", since)}`
        : `${paint("dim", "○")} ${ref} is still shipping to ${environment}, started ${since}. Run it again once it is done.`,
    failed: () => `${paint("red", "✗")} ${ref} failed on ${environment} ${since}`,
    refused: () =>
      `${paint("red", "✗")} ${ref} is gone from ${provider}: refused, or never uploaded. The same version is offered again.`,
    absent: () => `${paint("yellow", "?")} ${whatOf(context, entry)}`,
    unknown: () => `${paint("yellow", "?")} ${whatOf(context, entry)}`,
  };
  return lines[finding]();
};

/** Out, or uploaded and waiting for approval not long: nothing to do, so nothing is said. */
const isFine = (context: ReleaseContext, { finding, saved }: Settled) =>
  finding === "deployed" || (finding === "waiting" && !waitsLong(context, saved));

/** Only what needs a look is said. */
const sayLine: SaySettled = (context, entry) => {
  if (!isFine(context, entry)) context.output.line(`  ${lineOf(context, entry)}`);
};

/** Why a record failed when a person refused its upload, as the code host shows it. */
export const refusedOn = (context: ReleaseContext, unit: ReleaseUnit) =>
  `Refused on ${moduleOf(context, unit)?.provider ?? "its platform"}`;

/**
 * Closes a record as it turned out, saying why when given; the caller reads the new state from the
 * same deploy.
 */
export const close = async (
  context: ReleaseContext,
  deploy: Deploy,
  saved: SavedDeploy,
  outcome: DeployOutcome,
  description?: string,
): Promise<Deploy> => {
  const url = outcome === "success" ? saved.details?.url : null;
  await context.services.codeHost.finishDeployment({
    id: saved.id,
    outcome,
    ...(url ? { url } : {}),
    ...(description ? { description } : {}),
  });
  return closedAs(deploy, saved, outcome);
};

/** A deploy as it reads once closed with `outcome`. */
const closedAs = (deploy: Deploy, saved: SavedDeploy, outcome: DeployOutcome): Deploy => {
  const done = outcome === "success";
  return {
    title: deploy.title,
    state: done ? "done" : "none",
    saved: { ...saved, status: done ? "success" : "failed" },
  };
};

/**
 * Every ship of these units to an environment that an earlier run left in progress, newest first:
 * an older one a later ship went past is still settled, or it would stay open for good.
 */
export const leftInProgress = (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  { environment, units }: { environment: Environment; units: readonly ReleaseUnit[] },
) =>
  units.flatMap((unit) => {
    const names = recordedNames(moduleOf(context, unit)?.provider ?? "", environment);
    return deploys.flatMap((deploy) => {
      const { saved } = deploy;
      if (saved?.status !== "in-progress" || !names.includes(saved.destination)) return [];
      const version = versionOf(saved, unit.name, context.release.tagFormat);
      return version === null ? [] : [{ unit, latest: deploy, saved, version }];
    });
  });

/**
 * Checks the ships an earlier run left in progress on an environment, each unit's latest one: the
 * unit's platform first, then the CI run, then, with `ask`, the person. Each record is closed as it
 * turned out: a success once it is out, a failure when its run failed or its platform no longer holds
 * the upload a person had to approve. The rest is left as it is, and said. The deploys come back as
 * they are now. Null when one cannot be told and nobody is there to say.
 */
export const settleDeploys = async (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  { environment, units }: { environment: Environment; units: readonly ReleaseUnit[] },
  { ask = false, say = sayLine, write = true }: SettleOptions = {},
): Promise<{ deploys: Deploy[]; settled: Settled[] } | null> => {
  const settled: Settled[] = [];
  const closed = new Map<Deploy, Deploy>();
  const left = leftInProgress(context, deploys, { environment, units });
  // Each platform and run is asked at once: one after the other, five uploads took twenty seconds.
  // The person is still asked, and each record said and closed, in order.
  const findings = await Promise.all(
    left.map(({ unit, saved, version }) =>
      findingOf(context, unit, saved, { version, environment }),
    ),
  );
  for (const [index, { unit, latest, saved }] of left.entries()) {
    const found: Settled = { unit, saved, environment, finding: findings[index] ?? "unknown" };
    const finding = ask ? await askIfNeeded(context, found) : found.finding;
    if (finding === null) return null;
    const entry: Settled = { ...found, finding };
    say(context, entry);
    const refused = (ask && (await confirmRefused(context, entry))) || entry.finding === "refused";
    const outcome = refused ? "failure" : OUTCOMES[entry.finding];
    if (outcome && !write) {
      closed.set(latest, closedAs(latest, saved, outcome));
      entry.behind = outcome;
    } else if (outcome) {
      const why = refused ? refusedOn(context, unit) : undefined;
      // A token that only reads deployments leaves the record as it is; a ship needs it closed.
      const now = await close(context, latest, saved, outcome, why).catch((error: unknown) => {
        if (ask) throw error;
        return null;
      });
      if (now) {
        closed.set(latest, now);
        entry.outcome = outcome;
      }
    }
    settled.push(entry);
  }
  return { deploys: deploys.map((deploy) => closed.get(deploy) ?? deploy), settled };
};

/**
 * Settles the records left in progress on every step of the release path, each unit's latest at each
 * destination it ships to. Null when one cannot be told and nobody is there to say.
 */
export const settlePath = async (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  options: SettleOptions = {},
): Promise<{ deploys: Deploy[]; settled: Settled[] } | null> => {
  const settled: Settled[] = [];
  let current: Deploy[] = [...deploys];
  for (const environment of flowOf(context).path) {
    const units = context.release.units.filter((unit) =>
      unitPath(context, unit).path.includes(environment),
    );
    const result = await settleDeploys(context, current, { environment, units }, options);
    if (result === null) return null;
    current = result.deploys;
    settled.push(...result.settled);
  }
  return { deploys: current, settled };
};
