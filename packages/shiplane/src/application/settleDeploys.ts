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
import { checkout, decideContext, moduleOf, unitTarget } from "./targets";

/** How long the CI pipeline may take to list a run it was just asked for. */
const LISTED_WITHIN_MS = 2 * 60 * 1000;

/** What an unfinished record turned out to be, once its run and its platform were asked. */
type Finding = "deployed" | "waiting" | "running" | "failed" | "absent" | "unknown";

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

/** What the unit's own platform says: npm, EAS. "unknown" when it has none to ask. */
const askPlatform = async (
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

const findingOf = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  saved: SavedDeploy,
  at: { version: string; environment: Environment },
): Promise<Finding> => {
  try {
    const platform = await askPlatform(context, unit, at);
    // The platform holds the upload: only its approval is left.
    if (platform === "running" && saved.details?.awaits) return "waiting";
    if (platform === "deployed" || platform === "running") return platform;
    // The platform can't say it holds it: refused, or only not listed.
    if (saved.details?.awaits) return "running";
    const onPipeline = saved.details?.via === "ci" || saved.logUrl !== undefined;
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

/** The person says whether a ship from this machine still runs; null when there is nobody to ask. */
const askStillShipping = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  saved: SavedDeploy,
): Promise<Finding | null> => {
  const { output, prompter, clock } = context;
  const provider = moduleOf(context, unit)?.provider ?? "its platform";
  const since = ago(new Date(saved.at), clock.now());
  const what = `${saved.ref} started on this machine ${since}, and ${provider} does not have it.`;
  if (!prompter.interactive) {
    fail(context, `Is ${saved.ref} still shipping?`, what, ["shiplane"]);
    return null;
  }
  output.line(`  ${paint("yellow", "?")} ${what}`);
  return prompter.select(
    `Is ${saved.ref} still shipping, such as in another terminal?`,
    [
      { value: "running" as const, label: "Yes, leave it" },
      { value: "failed" as const, label: "No, ship the same version again" },
    ],
    "running",
  );
};

/** The person says whether a ship nobody can check went through; null when there is nobody to ask. */
const askPerson = async (
  context: ReleaseContext,
  unit: ReleaseUnit,
  saved: SavedDeploy,
  environment: Environment,
): Promise<Finding | null> => {
  const { output, prompter, clock, services } = context;
  const provider = moduleOf(context, unit)?.provider ?? "its platform";
  const since = ago(new Date(saved.at), clock.now());
  const where =
    saved.details?.via === "ci" ? `on ${ciLabel(services.ciPipeline)}` : "on this machine";
  const what = `${saved.ref} was cut off ${where} ${since}, and ${provider} can't say if it finished.`;
  if (!prompter.interactive) {
    fail(context, `Is ${saved.ref} running on ${environment}?`, what, ["shiplane"]);
    return null;
  }
  output.line(`  ${paint("yellow", "?")} ${what}`);
  const answer = await prompter.select(
    `Is it running on ${environment}?`,
    [
      { value: "failed" as const, label: "No, ship the same version again" },
      { value: "deployed" as const, label: "Yes, mark it done" },
    ],
    "failed",
  );
  return answer;
};

const OUTCOMES: Partial<Record<Finding, DeployOutcome>> = {
  deployed: "success",
  failed: "failure",
};

const say = (
  { output, clock }: ReleaseContext,
  finding: Finding,
  { ref, at, details }: SavedDeploy,
  environment: Environment,
) => {
  const since = ago(new Date(at), clock.now());
  const lines: Partial<Record<Finding, string>> = {
    deployed: `${paint("green", "✓")} ${ref} is on ${environment}`,
    waiting: `${paint("green", "✓")} ${ref} is uploaded: ${details?.awaits ?? ""}`,
    running: details?.awaits
      ? `${paint("dim", "○")} ${ref} waits for you: ${details.awaits}`
      : `${paint("dim", "○")} ${ref} is still shipping to ${environment}, started ${since}. Run it again once it is done.`,
    failed: `${paint("red", "✗")} ${ref} failed on ${environment} ${since}`,
  };
  if (lines[finding]) output.line(`  ${lines[finding]}`);
};

/** Closes a record as it turned out; the caller reads the new state from the same deploy. */
const close = async (
  context: ReleaseContext,
  deploy: Deploy,
  saved: SavedDeploy,
  outcome: DeployOutcome,
): Promise<Deploy> => {
  await context.services.codeHost.finishDeployment({ id: saved.id, outcome });
  const done = outcome === "success";
  return {
    title: deploy.title,
    state: done ? "done" : "none",
    saved: { ...saved, status: done ? "success" : "failed" },
  };
};

/** Each unit's latest ship to an environment, when an earlier run left it in progress. */
const leftInProgress = (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  { environment, units }: { environment: Environment; units: readonly ReleaseUnit[] },
) =>
  units.flatMap((unit) => {
    const names = recordedNames(moduleOf(context, unit)?.provider ?? "", environment);
    const latest = deploys.find(
      ({ saved }) =>
        saved !== undefined &&
        names.includes(saved.destination) &&
        versionOf(saved, unit.name, context.release.tagFormat) !== null,
    );
    const saved = latest?.saved;
    if (!latest || !saved || saved.status !== "in-progress") return [];
    const version = versionOf(saved, unit.name, context.release.tagFormat) ?? unit.version;
    return [{ unit, latest, saved, version }];
  });

/**
 * Closes the ships left in progress that went out since, such as a staged upload a person approved.
 * Asks and says nothing. One not out yet is left alone, not failed: it may be shipping right now.
 */
export const settleShipped = async (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  at: { environment: Environment; units: readonly ReleaseUnit[] },
): Promise<Deploy[]> => {
  const { environment } = at;
  const settled = new Map<Deploy, Deploy>();
  for (const { unit, latest, saved, version } of leftInProgress(context, deploys, at)) {
    const finding = await findingOf(context, unit, saved, { version, environment });
    if (finding !== "deployed") continue;
    // A token that only reads deployments leaves the record as it is.
    const closed = await close(context, latest, saved, "success").catch(() => null);
    if (closed) settled.set(latest, closed);
  }
  return deploys.map((deploy) => settled.get(deploy) ?? deploy);
};

/**
 * Checks the ships an earlier run left in progress on an environment, each unit's latest one: the CI
 * run first, then the unit's platform, else the person. Each record is closed as it turned out, and
 * the deploys come back as they are now. Null when one cannot be told and nobody is there to say.
 */
export const settleDeploys = async (
  context: ReleaseContext,
  deploys: readonly Deploy[],
  { environment, units }: { environment: Environment; units: readonly ReleaseUnit[] },
): Promise<Deploy[] | null> => {
  const settled = new Map<Deploy, Deploy>();
  for (const { unit, latest, saved, version } of leftInProgress(context, deploys, {
    environment,
    units,
  })) {
    const found = await findingOf(context, unit, saved, { version, environment });
    const finding =
      found === "unknown"
        ? await askPerson(context, unit, saved, environment)
        : found === "absent"
          ? await askStillShipping(context, unit, saved)
          : found;
    if (finding === null) return null;
    say(context, finding, saved, environment);
    const outcome = OUTCOMES[finding];
    if (outcome) settled.set(latest, await close(context, latest, saved, outcome));
    else if (
      finding === "running" &&
      saved.details?.awaits &&
      context.prompter.interactive &&
      // Never answered by --yes: the upload may still be approved.
      !context.options.yes &&
      (await context.prompter.confirm(`Was ${saved.ref} refused? Ship it again`, false))
    ) {
      settled.set(latest, await close(context, latest, saved, "failure"));
    }
  }
  return deploys.map((deploy) => settled.get(deploy) ?? deploy);
};
