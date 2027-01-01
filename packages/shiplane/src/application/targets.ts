import path from "node:path";

import type { RecordDetails } from "../domain/deployRecord";
import type { DeployPath } from "../domain/deploys";
import type { DeployFlow, Environment } from "../domain/environment";
import type { ReleaseUnit } from "../domain/unit";
import type { AfterShipContext, AppInput, ReleaseModule, Shipped } from "../modules/module";
import type { DeployOutcome } from "../ports/code-host.port";
import type { Command, DecideContext, Job } from "../ports/delivery.port";
import type { Release } from "./config/loadRelease";
import type { PathOf } from "./config/optionsFor";
import type { ReleaseContext } from "./context";
import { changesReaching, codeFolders } from "../domain/codeScope";
import { destinationOf } from "../domain/deploys";
import { entryOf, mergesReleasePr } from "../domain/environment";
import { flowOfPath } from "../domain/releasePath";
import { tagName } from "../domain/tags";
import { CommandFailed } from "../ports/shell.port";
import { CodeAsked } from "./codeAsked";
import { optionsFor } from "./config/optionsFor";
import { onlyVersionMoved } from "./manifest";
import { paint, reasonOf } from "./say";

/** The module that ships an app: the one its unit file names. */
export const moduleOf = ({ release }: ReleaseContext, unit: ReleaseUnit) =>
  release.modules.find(({ name }) => name === unit.module);

/** Whether a unit publishes to a package registry. */
export const isRegistry = (context: ReleaseContext, unit: ReleaseUnit) =>
  moduleOf(context, unit)?.capability === "package-registry";

/** An app's settings for an environment, its module's defaults applied first. */
export const resolvedOptions = (
  module: ReleaseModule,
  unit: ReleaseUnit,
  environment: Environment,
  units: readonly ReleaseUnit[],
  paths: PathOf,
): Record<string, unknown> => {
  const withDefaults = module.settings.parse(unit.options);
  return optionsFor({ ...unit, options: withDefaults }, environment, units, paths);
};

/** The way this repository's apps go to their users. */
export const flowOf = ({ release }: { release: Pick<Release, "appFlow"> }): DeployFlow =>
  release.appFlow;

/**
 * Whether shiplane merges the pull requests it opens, once the code host allows it: starting a
 * release to a step with `autoRelease` is the yes. Never when someone else approves them.
 */
export const mergesAlone = ({
  release: { appFlow, flow, step },
}: {
  release: Pick<Release, "appFlow" | "flow" | "step">;
}): boolean =>
  step
    ? flow.approval !== "required" && step.autoRelease === true
    : mergesReleasePr(appFlow, flow.approval);

/** The way one unit goes to its users: its module's own path when it has one, else the release's. */
export const unitFlow = (
  { release }: { release: Pick<Release, "appFlow" | "modules"> },
  unit: Pick<ReleaseUnit, "module">,
): DeployFlow => {
  const own = release.modules.find(({ name }) => name === unit.module)?.releasePath;
  const flow = own === undefined ? release.appFlow : flowOfPath(own);
  // A path that describes no flow is a config problem, said when the release loads.
  return typeof flow === "string" ? release.appFlow : flow;
};

/** A unit's own path; one nothing deploys only has its tag, made with the release. */
export const unitPath = (
  context: { release: Pick<Release, "appFlow" | "modules"> },
  unit: Pick<ReleaseUnit, "module">,
): DeployFlow => {
  const flow = unitFlow(context, unit);
  const releaseOnly = context.release.modules.find(({ name }) => name === unit.module)?.releaseOnly;
  return releaseOnly ? { path: [flow.path.at(-1) ?? flow.path[0]], users: flow.users } : flow;
};

/** The steps each unit's per-environment values are keyed by. */
export const pathsOf =
  (context: { release: Pick<Release, "appFlow" | "modules" | "step"> }): PathOf =>
  (unit) => {
    const paths = context.release.step?.paths ?? unitFlow(context, unit).path;
    return typeof paths === "function" ? paths(unit) : paths;
  };

/** Where a release deploys. */
export const entry = (context: { release: Pick<Release, "appFlow"> }) => entryOf(flowOf(context));

/** Where this checkout stands: the commit it is on and the branch releases start from. */
export interface Checkout {
  commit: string;
  defaultBranch: string;
}

/** The commit this machine is on and the default branch, read once for every unit a run looks at. */
export const checkout = async ({ services }: ReleaseContext): Promise<Checkout> => {
  const { sourceControl } = services;
  // Only the commit is read: fetching origin for it, once per unit and step, made reads slow.
  const [head, defaultBranch] = await Promise.all([
    sourceControl.head?.() ?? sourceControl.position().then((position) => position.head),
    sourceControl.defaultBranch(),
  ]);
  return { commit: head, defaultBranch };
};

/** The step a ship is for, or the branch a try is of. */
const stepOf = (
  context: ReleaseContext,
  unit: ReleaseUnit,
): Pick<AppInput, "step" | "trying" | "basedOn"> => {
  const { step } = context.release;
  if (!step) return {};
  if (step.trying === undefined) return { step: step.users ? "users" : "test" };
  const paths = pathsOf(context);
  const [first] = typeof paths === "function" ? paths(unit) : paths;
  return { trying: step.trying, basedOn: first };
};

/** What a module's stages are told about one app's tag. */
export const jobInput = (
  context: ReleaseContext,
  module: ReleaseModule,
  unit: ReleaseUnit,
  { tag, environment, commit, defaultBranch }: { tag: string; environment: Environment } & Checkout,
): AppInput => ({
  unit,
  tag,
  environment,
  commit,
  defaultBranch,
  options: resolvedOptions(module, unit, environment, context.release.units, pathsOf(context)),
  flow: unitFlow(context, unit),
  // A step before the last publishes under its own name: `latest` is what users install.
  ...(context.release.step?.users === false && module.capability === "package-registry"
    ? { distTag: context.release.step.trying ?? environment }
    : {}),
  ...stepOf(context, unit),
});

/** The module that ships a unit and the tag it ships, or null when no module claims it. */
export const unitTag = (context: ReleaseContext, unit: ReleaseUnit) => {
  const module = moduleOf(context, unit);
  if (!module) return null;
  return { module, tag: tagName(unit.name, unit.version, context.release.tagFormat) };
};

/** One unit aimed at an environment at a commit: its module, its tag, and what its stages are told. */
export const unitTarget = (
  context: ReleaseContext,
  { unit, environment, ...at }: { unit: ReleaseUnit; environment: Environment } & Checkout,
) => {
  const found = unitTag(context, unit);
  if (!found) return null;
  const input = jobInput(context, found.module, unit, { tag: found.tag, environment, ...at });
  return { ...found, input };
};

/** Where a tag lands and the jobs that ship it, as its module says. */
export const shipPlanOf = (context: ReleaseContext, module: ReleaseModule, input: AppInput) =>
  module.ship(decideContext(context), input);

/** Every file a release may move after a tag without changing what ships. */
export const versionFiles = (context: ReleaseContext) =>
  new Set(
    context.release.units.flatMap(
      (unit) =>
        moduleOf(context, unit)?.versionFiles?.(unit, context.release.units, context.open) ?? [],
    ),
  );

/** A command as a person would type it, variables first, secrets by name only. */
export const commandLine = ({ command, args, env, secrets }: Command) =>
  [
    ...Object.entries(env ?? {}).map(([key, value]) => `${key}=${value}`),
    command,
    ...args,
    ...(secrets ?? []).flatMap(({ flag, name }) => [flag, `${name}=$${name}`]),
  ].join(" ");

/**
 * Runs commands in a checkout in order; throws on the first failure. One that asks for a one-time
 * code gets `--otp`'s; refused in a terminal, a fresh one is asked and the same command runs again.
 */
export const runCommands = async (
  context: ReleaseContext,
  commands: readonly Command[],
  root: string,
) => {
  const { shell, output, options, prompter } = context;
  const secretArgs = (step: Command) =>
    (step.secrets ?? []).flatMap(({ flag, name }) => {
      const value = shell.env(name);
      if (value) return [flag, `${name}=${value}`];
      output.line(`  ! ${name} is not set: ${flag} left out`);
      return [];
    });
  const envOf = ({ env, asksForCode }: Command) =>
    asksForCode && options.otp ? { ...env, [asksForCode.readsFrom]: options.otp } : env;
  const quiet = options.quiet === true;
  const run = async (step: Command) => {
    let said = "";
    const reads =
      quiet ||
      step.asksForCode !== undefined ||
      step.alreadyDone !== undefined ||
      step.explains !== undefined;
    const status = await shell.attach(step.command, [...step.args, ...secretArgs(step)], {
      cwd: path.join(root, step.cwd ?? ""),
      env: envOf(step),
      shielded: true,
      ...(quiet ? { quiet } : {}),
      ...(reads ? { heard: (text: string) => (said += text) } : {}),
    });
    return { status, said };
  };
  for (const step of commands) {
    for (;;) {
      const { status, said } = await run(step);
      if (status === 0 || (step.alreadyDone && said.includes(step.alreadyDone))) break;
      if (!step.asksForCode || !said.includes(step.asksForCode.says)) {
        const hint = step.explains?.find(({ says }) => said.includes(says));
        throw new CommandFailed(
          `${step.command} exited with ${status}`,
          quiet ? said.trimEnd() : "",
          hint,
        );
      }
      const asked = new CodeAsked(step.command, options.otp !== undefined);
      if (!prompter.interactive) throw asked;
      const code = (await prompter.secret("npm one-time code"))?.trim();
      if (!code) throw asked;
      // Kept for the rest of the run: the next writes take it while it lasts.
      options.otp = code;
    }
  }
};

/** Runs commands whose status does not matter, such as putting a manifest back. */
const runAnyway = async (
  { shell, options }: ReleaseContext,
  commands: readonly Command[],
  root: string,
) => {
  for (const step of commands) {
    await shell.attach(step.command, [...step.args], {
      cwd: path.join(root, step.cwd ?? ""),
      env: step.env,
      shielded: true,
      ...(options.quiet ? { quiet: true } : {}),
    });
  }
};

/** Writes files as a job needs them, and gives back what puts each one as it was. */
const hold = ({ files }: ReleaseContext, needed: Readonly<Record<string, string>>) => {
  const originals = Object.keys(needed).map((file) => ({ file, text: files.read(file) }));
  Object.entries(needed).forEach(([file, text]) => files.write(file, text));
  return () =>
    originals.forEach(({ file, text }) => {
      if (text !== null) files.write(file, text);
    });
};

/** Runs a job's phases in a checkout: before, local, then cleanup. Throws on the first failure. */
const runIn = async (context: ReleaseContext, job: Job, root: string) => {
  const putBack = hold(context, job.files ?? {});
  try {
    await runCommands(context, [...(job.before ?? []), ...job.local], root);
  } finally {
    await runAnyway(context, job.cleanup ?? [], root);
    putBack();
  }
};

const SIGNALS = ["SIGINT", "SIGTERM"] as const;

/** What a person types to stop a release a Ctrl-C interrupted. */
export const STOP_WORD = "stop";

/**
 * Runs `work`, whose commands Ctrl-C does not reach: a person at a terminal is asked first, and only
 * typing `stop` ends the release; anything else keeps it going. Stopping interrupts the commands,
 * runs `onStop`, then lets the signal do what it would have. With nobody to ask, or on SIGTERM, it
 * stops at once.
 */
const askBeforeStopping = async <T>(
  { prompter, shell, output }: ReleaseContext,
  onStop: () => Promise<unknown>,
  work: () => Promise<T>,
) => {
  let asking = false;
  let done = false;
  const stop = (signal: NodeJS.Signals) => {
    detach();
    shell.interrupt?.();
    void onStop().finally(() => process.kill(process.pid, signal));
  };
  const onSignal = (signal: NodeJS.Signals) => {
    if (signal !== "SIGINT" || !prompter.interactive) return stop(signal);
    // One question at a time: a Ctrl-C while it is open answers it.
    if (asking) return;
    asking = true;
    void prompter
      .typed(
        `Stop the release? The command running now is cut off. Type ${STOP_WORD} to stop:`,
        STOP_WORD,
      )
      .then(
        (sure) => {
          asking = false;
          if (done) return;
          if (sure) stop(signal);
          else output.line(`  ${paint("dim", "Still shipping.")}`);
        },
        () => stop(signal),
      );
  };
  const detach = () => SIGNALS.forEach((signal) => process.off(signal, onSignal));
  SIGNALS.forEach((signal) => process.on(signal, onSignal));
  try {
    return await work();
  } finally {
    done = true;
    detach();
  }
};

/** What a ship is recorded as. */
export interface ShipRecord {
  /** The release tag, or the commit a try published. */
  ref: string;
  environment: Environment;
  /** The provider that ships it, whose name the record's environment starts with; none: plain. */
  provider?: string;
  /** What shipped, for the next run to read back. */
  details?: RecordDetails;
}

/** The environment a record is kept under: its provider's own, so each platform has its row. */
export const recordedAs = ({
  provider,
  environment,
}: Pick<ShipRecord, "provider" | "environment">) =>
  provider ? destinationOf(provider, environment) : environment;

/** What a unit's record says of this ship. */
export const detailsOf = (
  context: ReleaseContext,
  module: ReleaseModule,
  input: AppInput,
  {
    via,
    jobs,
    branch = input.defaultBranch,
  }: { via: DeployPath; jobs: readonly Job[]; branch?: string },
): RecordDetails => {
  const target = module.target?.(decideContext(context), input) ?? {
    name: input.unit.name,
    url: null,
  };
  const awaits = jobs.find(({ awaitsApproval }) => awaitsApproval)?.awaitsApproval;
  return {
    format: 1,
    unit: input.unit.name,
    version: input.unit.version,
    branch,
    environment: input.environment,
    provider: module.provider,
    target: target.name,
    url: target.url,
    via,
    ...(awaits ? { awaits } : {}),
    ...(input.trying ? { under: input.trying } : {}),
  };
};

/**
 * Opens the record of a ship, before anything runs: no ship without one. On a runner, the machine
 * that dispatched it opened it already, so it is taken over and linked to this run.
 */
const openRecord = async (context: ReleaseContext, record: ShipRecord): Promise<string> => {
  const { codeHost, ciPipeline } = context.services;
  const destination = recordedAs(record);
  const logUrl = ciPipeline.runUrl?.();
  const linked = logUrl ? { logUrl } : {};
  const { ref, details } = record;
  try {
    const dispatched = context.options.ci
      ? (await codeHost.deployments([destination])).find(
          ({ saved }) =>
            saved?.status === "in-progress" &&
            saved.ref === ref &&
            saved.destination === destination &&
            saved.details?.via === "ci",
        )?.saved
      : undefined;
    if (dispatched) {
      await codeHost.resumeDeployment({ id: dispatched.id, ...linked });
      return dispatched.id;
    }
    return await codeHost.startDeployment({
      ref,
      destination,
      ...linked,
      ...(details ? { details } : {}),
    });
  } catch (error) {
    throw new Error(
      `${ref} on ${record.environment}: deploy record not saved, so nothing shipped: ${reasonOf(error)}`,
      { cause: error },
    );
  }
};

/**
 * Runs a job's commands here in order, from this checkout. A job that asks for it is
 * recorded as a deploy: in progress first, then succeeded or failed (Ctrl-C included), linked to the
 * CI run doing it and to what shipped. One a person still has to approve is a success on the code
 * host, and waits for a later run to see it out. Throws on the first failed command.
 */
export const runHere = async (context: ReleaseContext, job: Job, record: ShipRecord) => {
  const { codeHost, ciPipeline } = context.services;
  const logUrl = ciPipeline.runUrl?.();
  const id = job.record ? await openRecord(context, record) : undefined;
  let finishing: Promise<void> | undefined;
  // Once only, whichever comes first: the job's end, or an interrupt that would leave it in progress.
  const finish = (outcome: DeployOutcome) => {
    const url = outcome === "success" ? record.details?.url : null;
    const awaits = outcome === "success" ? job.awaitsApproval : undefined;
    return (finishing ??=
      id === undefined
        ? Promise.resolve()
        : codeHost.finishDeployment({
            id,
            outcome,
            ...(logUrl ? { logUrl } : {}),
            ...(url ? { url } : {}),
            ...(awaits ? { awaits } : {}),
          }));
  };
  try {
    // A stopped release closes its open record as failed, or it would stay in progress for good.
    await askBeforeStopping(
      context,
      () => finish("failure"),
      () => runIn(context, job, context.release.root),
    );
  } catch (error) {
    // The command's failure is what the person needs: a record that cannot close says nothing more.
    await finish("failure").catch(() => undefined);
    throw error;
  }
  if (job.endsLater) return;
  // It shipped: a record left open is checked and closed by the next run.
  await finish("success").catch((error: unknown) =>
    context.output.line(
      `  ${paint("yellow", "!")} ${record.ref} on ${record.environment}: shipped, its record stays open until the next run: ${reasonOf(error)}`,
    ),
  );
};

/**
 * Records each ship, then dispatches the ship workflow for them and returns at once: the runner takes
 * the records over. A dispatch the pipeline refuses closes them as failed.
 */
export const dispatchShip = async (
  context: ReleaseContext,
  {
    ref,
    destination,
    records,
    direct = false,
  }: {
    ref: string;
    destination: string;
    records: readonly ShipRecord[];
    /** On the ref itself: a branch is tried with its own workflow, never the default one's. */
    direct?: boolean;
  },
) => {
  const { ciPipeline, codeHost } = context.services;
  const opened: string[] = [];
  try {
    for (const record of records) opened.push(await openRecord(context, record));
    const inputs = {
      units: records.flatMap(({ details }) => details?.unit ?? []).join(" "),
      destination,
    };
    const { shipWorkflow } = ciPipeline;
    await (direct
      ? ciPipeline.dispatch(shipWorkflow, ref, inputs, { direct })
      : ciPipeline.dispatch(shipWorkflow, ref, inputs));
  } catch (error) {
    for (const id of opened) {
      await codeHost.finishDeployment({ id, outcome: "failure" }).catch(() => undefined);
    }
    throw error;
  }
};

/** Which changed files can reach what a unit ships. */
const reaching = async (context: ReleaseContext, unit: ReleaseUnit) => {
  const { versioning } = context.services;
  const [dependencies, folders] = await Promise.all([
    versioning.dependencies(),
    versioning.folders(),
  ]);
  const scope = {
    own: [unit.dir, ...codeFolders(unit.packageName, dependencies, folders)],
    workspace: Object.values(folders),
    versionFiles: versionFiles(context),
  };
  return (files: readonly string[]) => changesReaching(files, scope);
};

/** What a module's per-app stages may read and run. */
export const decideContext = (context: ReleaseContext): DecideContext => ({
  root: context.release.root,
  shell: context.shell,
  sourceControl: context.services.sourceControl,
  codeHost: context.services.codeHost,
  ciPipeline: context.services.ciPipeline,
  units: context.release.units,
  tagFormat: context.release.tagFormat,
  versionFiles: versionFiles(context),
  now: () => context.clock.now(),
  open: context.open,
  changedCode: async (unit, from, to) => {
    const [files, filter] = await Promise.all([
      context.services.sourceControl.diffNames(from, to),
      reaching(context, unit),
    ]);
    const { fileAt } = context.services.sourceControl;
    const counted = await Promise.all(
      filter(files).map(async (file) => {
        // Releasing a package it uses moves that package's version, not the code it was tested with.
        const isOther =
          path.posix.basename(file) === "package.json" &&
          file !== "package.json" &&
          file !== path.posix.join(unit.dir, "package.json");
        if (!isOther) return [file];
        const [before, after] = await Promise.all([fileAt(from, file), fileAt(to, file)]);
        return onlyVersionMoved(before, after) ? [] : [file];
      }),
    );
    return counted.flat();
  },
});

/** What a module may read once apps ship. */
export const afterShipContext = (context: ReleaseContext): AfterShipContext => ({
  open: context.open,
  tagFormat: context.release.tagFormat,
  subjectsReaching: async (unit, from, to) => {
    const [commits, filter] = await Promise.all([
      context.services.sourceControl.commitsBetween(from, to),
      reaching(context, unit),
    ]);
    return commits.filter(({ files }) => filter(files).length > 0).map(({ subject }) => subject);
  },
});

/** A package registry has no staging and nothing deploys a release-only unit: no environment. */
export const hasNoEnvironment = ({ kind, releaseOnly }: ReleaseModule) =>
  kind === "published-package" || releaseOnly === true;

/**
 * What the person reads for an environment: when no unit has one, the first is where users get them,
 * so it reads "live". Naming no unit asks about the whole repository.
 */
export const environmentLabel = (
  context: ReleaseContext,
  units: Iterable<string>,
  environment: string,
) => {
  if (environment !== entry(context) || context.release.step) return environment;
  const named = [...units];
  const names = named.length > 0 ? named : context.release.units.map(({ name }) => name);
  const noneHasOne =
    names.length > 0 &&
    names.every((name) => {
      const unit = context.release.units.find((candidate) => candidate.name === name);
      const module = unit && moduleOf(context, unit);
      return module !== undefined && hasNoEnvironment(module);
    });
  return noneHasOne ? "live" : environment;
};

/** Where a sentence sends units: "to staging", or "live" when none of them has an environment. */
export const destination = (
  context: ReleaseContext,
  units: Iterable<string>,
  environment: string,
) => {
  const label = environmentLabel(context, units, environment);
  return label === "live" ? label : `to ${label}`;
};

/** What a feature reads of a shipped version: its name as people know it, and where to get it. */
export const shippedOf = (
  context: ReleaseContext,
  { unit, module, input }: { unit: ReleaseUnit; module: ReleaseModule; input: AppInput },
  tag: string,
  environment: Environment,
): Shipped => {
  const decide = decideContext(context);
  const page = module.page?.(decide, input);
  const { step } = context.release;
  const since = step?.since?.get(unit.name);
  return {
    unit,
    tag,
    environment,
    name: module.publishedName?.(decide, input) ?? unit.name,
    ...(page ? { page } : {}),
    // Users do not have it yet: a feature reads its changes up to there, and says no more.
    ...(step && !step.users ? { commit: step.test ? input.commit : tag } : {}),
    ...(since ? { since } : {}),
  };
};
