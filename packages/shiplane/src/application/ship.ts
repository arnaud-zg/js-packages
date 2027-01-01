import type { DeployPath, WebShip } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { WorkflowJob } from "../domain/shipRoute";
import type { ReleaseUnit } from "../domain/unit";
import type { AppInput, ReleaseModule } from "../modules/module";
import type { Deploy } from "../ports/code-host.port";
import type { Decision, Job, ShipKind } from "../ports/delivery.port";
import type { Shipment } from "./askPath";
import type { ReleaseContext } from "./context";
import type { Setup } from "./setUpFirst";
import type { Outcomes, ShipStep } from "./shipSteps";
import type { ShipRecord } from "./targets";
import type { StartedRun } from "./watchRuns";
import { destinationOf, onlyVersionFiles, recordedNames, webShip } from "../domain/deploys";
import { previousOf, reachesUsers } from "../domain/environment";
import { yesAllowed } from "../domain/governance";
import { choosesPath, forcedPath, routeChoice, shipRuns } from "../domain/shipRoute";
import { runLabel } from "../domain/words";
import { askPaths, ciLabel, pathLabel } from "./askPath";
import { installCommandOf } from "./buildCommand";
import { buildingIfNeeded } from "./buildIfNeeded";
import { checkEnvBeforeDeploy } from "./checkEnvBeforeDeploy";
import { atDestination } from "./destinations";
import { runFollowUps } from "./followUps";
import { mapLimit } from "./mapLimit";
import { publishRoute } from "./publishRoute";
import { pullRequestFirst } from "./pullRequestFirst";
import { deployedOn, recordedPath } from "./readScope";
import { signIn, signInsOf } from "./requirements";
import { confirm, fail, paint } from "./say";
import { isShipping, readDeploys, settleDeploys } from "./settleDeploys";
import { setUpFirst } from "./setUpFirst";
import { runShipSteps, writePlan, writeResult, writeWarning } from "./shipSteps";
import {
  checkout,
  decideContext,
  destination,
  detailsOf,
  dispatchShip,
  entry,
  environmentLabel,
  flowOf,
  jobInput,
  runCommands,
  runHere,
  shippedOf,
  shipPlanOf,
  unitFlow,
  unitTag,
  versionFiles,
} from "./targets";
import { writeVersions } from "./testVersions";
import { removeFinishedTries } from "./tries";
import { watchApproval } from "./watchApproval";
import { holdRuns, watchRuns } from "./watchRuns";

interface Ready {
  unit: ReleaseUnit;
  module: ReleaseModule;
  input: AppInput;
  kind: ShipKind;
  jobs: Job[];
  /** Its module decided for itself: the moved-past check is already its own. */
  decided: boolean;
  /** Why this machine cannot ship it, as its module decided. */
  notLocal: string | null;
  /** Main moved past its tag: this machine ships it only from a checkout of the tag. */
  movedPast: boolean;
  /** The person already said go for it. */
  confirmed: boolean;
}

const WEB_STATUS: Record<Exclude<WebShip, "deploy" | "not-on-previous">, string> = {
  deploying: "deploying already",
  shipped: "already there",
};

/** A web unit decides from GitHub Deployments, which a ship records once it rolled out. */
const webDecision = (
  context: ReleaseContext,
  module: ReleaseModule,
  input: AppInput,
  history: Deploy[],
): Decision => {
  const { jobs } = shipPlanOf(context, module, input);
  const { environment, tag } = input;
  const flow = unitFlow(context, input.unit);
  const previous = previousOf(flow, environment);
  const ship = webShip({
    environment,
    flow,
    run: deployedOn(history, tag, recordedNames(module.provider, environment)),
    onPrevious:
      previous === null ||
      deployedOn(history, tag, recordedNames(module.provider, previous)) === "done",
  });
  if (ship === "deploy") return { action: "ship", kind: "deploy", jobs };
  return {
    action: "none",
    status:
      ship === "not-on-previous" ? `not on ${previous} yet: ship it there first` : WEB_STATUS[ship],
  };
};

/**
 * Where a choice stands, then the person's pick: its jobs ship, or nothing does and it is held.
 * With nobody to answer, a choice that says so fails instead.
 */
const chosen = async (
  context: ReleaseContext,
  choice: Extract<Decision, { action: "choose" }>,
): Promise<Extract<Decision, { action: "ship" | "none" | "fail" }>> => {
  const { output, prompter, options } = context;
  // Only a choice that names what to say refuses unattended; any other is asked whenever it can be.
  if (choice.unattended && (!prompter.interactive || options.ci)) {
    return { action: "fail", ...choice.unattended };
  }
  output.line();
  choice.lines.forEach((line) => output.line(`  ${line}`));
  output.line();
  const value = prompter.interactive
    ? await prompter.select(
        choice.question,
        choice.options.map(({ value, label, hint, disabled }) => ({
          value,
          label,
          hint,
          disabled,
        })),
        choice.suggested,
      )
    : null;
  const picked = choice.options.find((option) => option.value === value);
  picked?.then?.forEach((line) => output.line(`  ${line}`));
  const jobs = picked?.jobs ?? [];
  return jobs.length > 0
    ? {
        action: "ship",
        kind: choice.kind ?? "update",
        jobs,
        ...(choice.notLocal ? { notLocal: choice.notLocal } : {}),
        ...(choice.confirmed ? { confirmed: true } : {}),
      }
    : { action: "none", status: choice.held };
};

/** Units checked at once: their platforms answer slowly, each on its own. */
const CHECKS_AT_ONCE = 4;

/**
 * What the deploy records say, once the ships left in progress are checked, and the units whose
 * upload is still on its way or still waits for a person's approval, which nothing ships over; null
 * when one cannot be told. A runner ships what its dispatch recorded, so a record in progress there
 * is its own.
 */
const recordsOf = async (
  context: ReleaseContext,
  environment: Environment,
  units: readonly ReleaseUnit[],
) => {
  const recorded = await readDeploys(context, recordedPath(context.release));
  if (context.options.ci) {
    return { deploys: recorded.filter(({ state }) => state !== "running"), held: new Set() };
  }
  const settled = await settleDeploys(context, recorded, { environment, units }, { ask: true });
  if (!settled) return null;
  const held = new Set(
    settled.settled
      .filter(
        ({ finding, saved, outcome }) =>
          finding === "running" && saved.details?.awaits !== undefined && outcome === undefined,
      )
      .map(({ unit }) => unit.name),
  );
  return { deploys: settled.deploys, held };
};

/**
 * What every picked unit needs on the environment, in dispatch order, said as it goes. Every unit is
 * checked at once, then each is settled in order. A module may first need a small PR merged (a
 * version moving): it opens, merges, and that unit and every one after it decide again. Null when
 * one of them refused.
 */
const decideAll = async (
  context: ReleaseContext,
  environment: Environment,
  { scope, again }: { scope: ReadonlySet<string> | undefined; again: boolean },
): Promise<Ready[] | null> => {
  const { release, services, output } = context;
  const picked = release.units.flatMap((unit) => {
    const found = unitTag(context, unit);
    if ((scope && !scope.has(unit.name)) || !found) return [];
    return [{ unit, ...found }];
  });
  const records = await recordsOf(
    context,
    environment,
    picked.map(({ unit }) => unit),
  );
  if (records === null) return null;
  const { deploys: recorded, held } = records;
  const tagged = await mapLimit(
    picked,
    CHECKS_AT_ONCE,
    async ({ module, tag }) =>
      module.decide !== undefined || (await services.sourceControl.tagCommit(tag)) !== null,
  );
  const units = picked
    .filter((_, index) => tagged[index])
    .map(({ unit, module, tag }) => {
      const decide = async () => {
        const at = await checkout(context);
        const input = jobInput(context, module, unit, { tag, environment, ...at });
        const names = recordedNames(module.provider, environment);
        const decision: Decision = !module.decide
          ? webDecision(
              context,
              module,
              input,
              again ? recorded.filter(({ state }) => state === "running") : recorded,
            )
          : held.has(unit.name)
            ? { action: "none", status: "not out yet" }
            : isShipping(context, recorded, { unit, names })
              ? { action: "none", status: WEB_STATUS.deploying }
              : await module.decide(decideContext(context), input);
        return { input, decision };
      };
      const checked = module.kind === "published-package" ? module.provider : environment;
      const label = module.releaseOnly
        ? `Checking what ${tag} needs`
        : `Checking what ${tag} needs on ${checked}`;
      const on = module.releaseOnly ? null : checked;
      return { unit, module, tag, decide, label, on };
    });
  const [only] = units;
  const places = new Set(units.map(({ on }) => on));
  const [place] = places;
  const batchLabel = `Checking what ${units.length} units need${places.size === 1 && place ? ` on ${place}` : ""}`;
  let done = 0;
  const firstLook = !only
    ? []
    : units.length === 1
      ? [await context.progress.during(only.label, "thinking", only.decide)]
      : await context.progress.during(
          batchLabel,
          "thinking",
          () =>
            mapLimit(units, CHECKS_AT_ONCE, async ({ decide }) => {
              const result = await decide();
              done += 1;
              return result;
            }),
          { done: () => done, total: units.length },
        );
  const ready: Ready[] = [];
  const setups: Setup[] = [];
  // A merged PR moves main: every unit after it decides again on the new commit.
  let moved = false;
  for (const [index, { unit, module, tag, decide, label }] of units.entries()) {
    const looked = firstLook[index];
    if (!looked) continue;
    let { input, decision } = moved
      ? await context.progress.during(label, "thinking", decide)
      : looked;
    while (decision.action === "pull-request") {
      const merged = await pullRequestFirst(context, decision);
      if (merged === "failed") return null;
      if (merged === "declined") {
        decision = { action: "none", status: "left for later" };
        break;
      }
      moved = true;
      ({ input, decision } = await decide());
    }
    if (decision.action === "choose") decision = await chosen(context, decision);
    if (decision.action === "fail") {
      fail(context, decision.title, decision.detail, decision.commands);
      return null;
    }
    if (decision.action === "none") {
      if (decision.fromMachine) {
        setups.push({ unit, tag, status: decision.status, provider: module.provider });
        continue;
      }
      output.line(`  ${paint("dim", "·")} ${tag}  ${paint("dim", decision.status)}`);
      continue;
    }
    ready.push({
      unit,
      module,
      input,
      kind: decision.kind,
      jobs: decision.jobs,
      decided: module.decide !== undefined,
      notLocal: decision.notLocal ?? null,
      movedPast:
        decision.fromTag === true ||
        (module.decide === undefined && choosesPath(decision) && (await movedPast(context, input))),
      confirmed: decision.confirmed === true,
    });
  }
  return setUpFirst(context, environment, ready, setups);
};

/** Main changed more than version files since the tag: this checkout is not the tag's code. */
const movedPast = async (context: ReleaseContext, input: AppInput) =>
  !onlyVersionFiles(
    await context.services.sourceControl.diffNames(input.tag, "HEAD"),
    versionFiles(context),
  );

/** Packages to publish, one run for each commit tagged: a runner reads its versions from its tags. */
const byCommit = async (context: ReleaseContext, packages: readonly Ready[]) => {
  const groups = new Map<string, Ready[]>();
  for (const entry of packages) {
    const { tag } = entry.input;
    const commit = (await context.services.sourceControl.tagCommit(tag)) ?? tag;
    groups.set(commit, [...(groups.get(commit) ?? []), entry]);
  }
  return [...groups.values()].flatMap((entries) =>
    entries[0] ? [{ ref: entries[0].input.tag, entries }] : [],
  );
};

/** A checkout of the tag is offered to a person or taken with --via local; a script keeps CI. */
const checksOutTags = (context: ReleaseContext, forced: DeployPath | undefined) =>
  context.services.sourceControl.checkoutAt !== undefined &&
  (context.prompter.interactive || forced === "local");

/** Why a path cannot ship a unit, or null when it can. */
const blockedOn = async (
  context: ReleaseContext,
  path: DeployPath,
  { input, jobs, decided, notLocal, movedPast }: Ready,
  forced?: DeployPath,
): Promise<string | null> => {
  const { services } = context;
  if (path === "ci") {
    const workflow = services.ciPipeline.shipWorkflow;
    // Where a ref holds the workflow is the pipeline's to say; one that says nothing is not checked.
    const file = services.ciPipeline.workflowFile?.(workflow);
    for (const { ci } of jobs) {
      if (!ci) return "only ships from this machine";
      if (file === undefined) continue;
      if ((await services.sourceControl.fileAt(ci.ref, file)) !== null) continue;
      const onMain =
        ci.ref !== input.defaultBranch &&
        (await services.sourceControl.fileAt(input.defaultBranch, file)) !== null;
      return onMain ? `predates ${workflow}` : `no ${workflow}`;
    }
    return null;
  }
  if (decided) return notLocal;
  return movedPast && !checksOutTags(context, forced)
    ? `${input.defaultBranch} moved past it`
    : null;
};

/** What to do instead, when the path a person forced cannot ship a unit. */
const instead = (context: ReleaseContext, forced: DeployPath) =>
  forced === "ci"
    ? "ship it from this machine"
    : `this machine builds its checkout, ship it through ${ciLabel(context.services.ciPipeline)}`;

const takes = (context: ReleaseContext, path: DeployPath) =>
  `ships ${path === "ci" ? "through" : "from"} ${pathLabel(context.services.ciPipeline, path)}`;

/**
 * The way a unit ships: the forced one when it can, the only one left when the other cannot, or
 * asked. Said whenever it is not asked.
 */
const routeOf = async (
  context: ReleaseContext,
  entry: Ready,
  forced: DeployPath | undefined,
): Promise<DeployPath | "ask" | "skip" | "stuck"> => {
  const say = (mark: string, why: string) =>
    context.output.line(`  ${mark} ${entry.input.tag}  ${paint("dim", why)}`);
  if (forced) {
    const why = await blockedOn(context, forced, entry, forced);
    if (!why) return forced;
    say(paint("yellow", "!"), `${why}: ${instead(context, forced)}`);
    return "skip";
  }
  const ci = await blockedOn(context, "ci", entry);
  const local = await blockedOn(context, "local", entry);
  const choice = routeChoice({ ci, local });
  // Both ways can: the config's way when it names one, else the person picks.
  if (choice.route === "ask") return context.release.via ?? "ask";
  if (choice.route === "stuck") {
    say(paint("red", "✗"), `${ci}, and ${local}: nothing can ship it`);
    // Doctor writes the workflow, which ships any tag.
    if (ci?.startsWith("no ")) {
      context.output.line(
        `    ${paint("cyan", "pnpm shiplane doctor")}  adds it, for the next version`,
      );
    }
    return "stuck";
  }
  say(paint("dim", "·"), `${choice.blocked}: ${takes(context, choice.route)}`);
  return choice.route;
};

const shipmentOf =
  (shipWorkflow: string) =>
  ({ unit, module, input, jobs, movedPast }: Ready): Shipment => ({
    item: { app: unit.name, tag: input.tag, kind: "deploy" },
    ...(movedPast ? { movedOn: input.defaultBranch } : {}),
    workflows: jobs.some(({ ci }) => ci) ? [shipWorkflow] : [],
    typicalMinutes: module.typicalMinutes,
  });

/** Each job the workflow ships, in order, with the commit its ref tags: the default branch moves, so it has none. */
const workflowJobs = async ({ services }: ReleaseContext, entries: readonly Ready[]) => {
  const refs = entries.flatMap(({ unit, jobs, input, module }) =>
    jobs.flatMap(({ ci }) =>
      ci
        ? [
            {
              unit: unit.name,
              ref: ci.ref,
              moves: ci.ref === input.defaultBranch,
              provider: module.provider,
            },
          ]
        : [],
    ),
  );
  const jobs: WorkflowJob[] = [];
  for (const { unit, ref, moves, provider } of refs) {
    const commit = moves ? null : await services.sourceControl.tagCommit(ref);
    jobs.push({ unit, ref, commit, provider });
  }
  return jobs;
};

/** `Ship a through <the CI pipeline>`, or each tag with its way when they differ. */
const shipQuestion = (
  going: Ready[],
  paths: ReadonlyMap<Ready, DeployPath>,
  environment: string,
  context: ReleaseContext,
) => {
  const label = environmentLabel(
    context,
    going.map(({ unit }) => unit.name),
    environment,
  );
  const used = [...new Set(going.flatMap((entry) => paths.get(entry) ?? []))];
  const [only] = used;
  const names = going
    .map((entry) => {
      const path = paths.get(entry);
      return used.length > 1 && path
        ? `${entry.input.tag} (${pathLabel(context.services.ciPipeline, path)})`
        : entry.input.tag;
    })
    .join(", ");
  const how =
    used.length === 1 && only ? ` through ${pathLabel(context.services.ciPipeline, only)}` : "";
  return `Ship ${names} ${label === "live" ? "live" : `to ${label}`}${how}?`;
};

/** Where users are refuses --yes and asks for its name; on a runner, the person typed it before the dispatch. */
const mayStart = async (context: ReleaseContext, environment: Environment) => {
  const { output, prompter, options } = context;
  if (options.ci || options.agreed) return true;
  const flow = flowOf(context);
  if (!yesAllowed(environment, options.yes, flow)) {
    fail(context, `No --yes on ${environment}`, `every ${environment} step asks a person.`, [
      `shiplane ship --channel ${environment}`,
    ]);
    return false;
  }
  if (!reachesUsers(flow, environment)) return true;
  if (await prompter.typed(`Type "${environment}" to start:`, environment)) return true;
  output.line(paint("dim", "Nothing ran."));
  return false;
};

/**
 * The path each unit that chooses one takes: said when only one can, else asked. Null when the
 * person was asked and gave no answer. A picked unit nothing can ship, or not the way that was
 * forced, fails the run, after the others shipped.
 */
const pathsOf = async (
  context: ReleaseContext,
  {
    environment,
    ready,
    forced,
  }: { environment: Environment; ready: readonly Ready[]; forced: DeployPath | undefined },
) => {
  const paths = new Map<Ready, DeployPath>();
  const unanswered: Ready[] = [];
  let stuck = false;
  for (const entry of ready.filter(choosesPath)) {
    const route = await routeOf(context, entry, forced);
    if (route === "ask") unanswered.push(entry);
    if (route === "stuck" || route === "skip") stuck = true;
    if (route === "ci" || route === "local") paths.set(entry, route);
  }
  if (unanswered.length === 0) return { paths, stuck };
  const answers = await askPaths(
    context,
    environment,
    unanswered.map(shipmentOf(context.services.ciPipeline.shipWorkflow)),
  );
  if (!answers) return null;
  unanswered.forEach((entry, index) => {
    const answer = answers[index];
    if (answer) paths.set(entry, answer);
  });
  return { paths, stuck };
};

const prepareStep = (
  context: ReleaseContext,
  { unit, input, jobs }: Ready,
  built: ReadonlySet<string>,
): ShipStep[] => {
  if (built.has(unit.name)) return [];
  const step = buildingIfNeeded(context, { unit, tag: input.tag, jobs });
  if (step === null) return [];
  return [
    {
      ...step,
      tags: [input.tag],
      unit: unit.name,
      stage: "prepare",
    },
  ];
};

/** What a unit's deploy record holds. */
const recordOf = (context: ReleaseContext, entry: Ready, via: DeployPath): ShipRecord => ({
  ref: entry.input.tag,
  environment: entry.input.environment,
  provider: entry.module.provider,
  details: detailsOf(context, entry.module, entry.input, { via, jobs: entry.jobs }),
});

/** Each job of a unit run from `context`'s root, its deploy recorded. */
const jobSteps = (context: ReleaseContext, entry: Ready): ShipStep[] =>
  entry.jobs.map((job) => ({
    label: job.label,
    run: () => runHere(context, job, recordOf(context, entry, "local")),
    tags: [entry.input.tag],
    unit: entry.unit.name,
    stage: "ship",
  }));

/**
 * A tag main moved past ships from a fresh checkout of it, installed apart, removed in any case.
 * Every unit going with it has its version there too: a package reads those it depends on.
 */
const fromCheckout = (
  context: ReleaseContext,
  entry: Ready,
  going: readonly Ready[],
): ShipStep => ({
  label: `ship ${entry.input.tag} from a fresh checkout of it`,
  run: async () => {
    const checkout = await context.services.sourceControl.checkoutAt?.(entry.input.tag);
    if (!checkout) throw new Error(`no checkout of ${entry.input.tag}`);
    try {
      const files = context.filesAt?.(checkout.root) ?? context.files;
      const at = { ...context, files, release: { ...context.release, root: checkout.root } };
      if (context.release.step?.test) writeVersions(at, testUnits(going));
      await runCommands(at, [installCommandOf(context)], checkout.root);
      // Nothing is built there yet, whatever this run built from its own commit.
      for (const step of [...prepareStep(at, entry, new Set()), ...jobSteps(at, entry)]) {
        await step.run();
      }
    } finally {
      await checkout.remove();
    }
  },
  tags: [entry.input.tag],
  unit: entry.unit.name,
  stage: "ship",
});

const testUnits = (going: readonly Ready[]) => going.map(({ unit }) => unit);

/** What a job still waits on a person for, when one of its jobs says so. */
const approvalOf = ({ jobs }: Ready) =>
  jobs.find(({ awaitsApproval }) => awaitsApproval)?.awaitsApproval;

/** Says what ships on its own, and what waits for a person, such as a staged npm upload. */
const sayTriggered = (context: ReleaseContext, going: Ready[], environment: Environment) => {
  const onTheirOwn = going.filter((entry) => !approvalOf(entry));
  if (onTheirOwn.length > 0) {
    const names = onTheirOwn.map(({ input }) => input.tag).join(", ");
    const where = destination(
      context,
      onTheirOwn.map(({ unit }) => unit.name),
      environment,
    );
    context.progress.say(
      "happy",
      `${paint(["bold", "green"], "✓ Triggered.")} ${paint("dim", `${names}, shipping ${where} on their own.`)}`,
    );
  }
  for (const entry of going) {
    const approval = approvalOf(entry);
    if (!approval) continue;
    context.progress.say(
      "resting",
      `${paint(["bold", "yellow"], "⏸ Waiting for you.")} ${entry.input.tag} is not out yet: ${approval}.`,
    );
  }
};

/**
 * A unit shipped through the CI pipeline is followed up by the runner, once its deploy succeeded:
 * this machine only dispatched it, so a comment from here would say it is out before it is.
 */
const sayRunnerFollowsUp = (context: ReleaseContext, dispatched: number) => {
  if (dispatched === 0 || context.release.features.length === 0) return;
  const label = ciLabel(context.services.ciPipeline);
  context.output.line(
    `  ${paint("dim", "·")} ${paint("dim", `Follow-ups run on ${label} once each deploy succeeds.`)}`,
  );
};

/**
 * Ships every picked unit its environment does not run yet, and returns once each one is
 * triggered: EAS builds and workflows go on on their own, a Fly deploy from here once rolled out.
 * Where users are asks for its name first. False on a failure.
 */
export const shipTo = async (
  context: ReleaseContext,
  environment: Environment,
  {
    scope,
    via,
    envChecked = new Set(),
    built = new Set(),
    held,
    again = false,
  }: {
    scope?: ReadonlySet<string>;
    via?: DeployPath;
    /** Units whose env this run already checked on this environment. */
    envChecked?: ReadonlySet<string>;
    /** Units this run already built from this commit. */
    built?: ReadonlySet<string>;
    /** Takes the runs started, for the caller to follow, instead of following them here. */
    held?: StartedRun[];
    /** Ship a version the step had before: the caller settled that it goes there. */
    again?: boolean;
  },
): Promise<boolean> => {
  // A run at a destination ships that platform's apps, to the environment it names.
  const platform = atDestination(context.release, environment);
  if (platform) {
    const units = platform.units.filter((name) => scope === undefined || scope.has(name));
    return shipTo(context, platform.environment, {
      scope: new Set(units),
      via,
      envChecked,
      built,
      held,
      again,
    });
  }
  const { output, prompter, options, services } = context;
  if (!(await mayStart(context, environment))) return false;
  const ready = await decideAll(context, environment, { scope, again });
  if (!ready) return false;
  if (ready.length === 0) {
    context.progress.say(
      "resting",
      paint("dim", `Nothing to ship ${destination(context, scope ?? [], environment)}.`),
    );
    writeWarning(context, "Nothing shipped", [
      `No unit has a tag that ${environment} does not run yet.`,
    ]);
    return true;
  }
  const toCheck = ready.map(({ unit }) => unit).filter(({ name }) => !envChecked.has(name));
  const listing = new Set(
    toCheck.filter((unit) => unit.checkEnvBeforeDeploy).map(({ name }) => name),
  );
  const signedIn =
    listing.size === 0 ||
    (await signIn(context, {
      requirements: signInsOf(context.release, listing),
      again: "ship again",
    }));
  if (!signedIn) return false;
  if (!(await checkEnvBeforeDeploy(context, { environment, units: toCheck }))) return false;
  const routed = await pathsOf(context, {
    environment,
    ready,
    forced: forcedPath({ ci: options.ci, via }),
  });
  if (!routed) {
    output.line(paint("dim", "  Nothing shipped."));
    // Cancelled by the person is fine; no terminal to ask is a failure a script should see.
    return prompter.interactive;
  }
  const { paths, stuck } = routed;
  // One question and one run for every package a release publishes, not one each.
  const packages =
    environment === entry(context)
      ? ready.filter(
          ({ module, kind, jobs }) =>
            module.kind === "published-package" &&
            kind === "publish" &&
            jobs.some(({ needsBuild }) => needsBuild),
        )
      : [];
  const [firstPackage] = packages;
  const publishTo = firstPackage
    ? destinationOf(firstPackage.module.provider, environment)
    : environment;
  if (firstPackage) {
    const route = await publishRoute(context, {
      environment: publishTo,
      ref: firstPackage.input.tag,
      what: packages.map(({ input }) => input.tag).join(", "),
      via,
    });
    if (route === "refused") return false;
    if (route === null) {
      output.line(paint("dim", "  Nothing shipped."));
      return true;
    }
    packages.forEach((entry) => paths.set(entry, route));
  }
  const toDispatch = packages.filter((entry) => paths.get(entry) === "ci");
  const going = ready.filter((entry) => !choosesPath(entry) || paths.has(entry));
  if (going.length === 0) return !stuck;
  // A checkout of the tag is apart from this one: what is uncommitted here does not ship.
  const runsHere = going.some((entry) => paths.get(entry) === "local" && !entry.movedPast);
  if (runsHere && !(await services.sourceControl.isClean())) {
    fail(
      context,
      "Uncommitted changes",
      "this machine ships its checkout: commit or stash them first.",
    );
    return false;
  }
  if (
    !options.agreed &&
    going.some(({ confirmed }) => !confirmed) &&
    !(await confirm(
      context,
      shipQuestion(going, paths, environment, context),
      !reachesUsers(flowOf(context), environment),
    ))
  ) {
    context.progress.say("resting", paint("dim", "Nothing shipped."));
    // Declined by the person is fine; no terminal to ask is a failure a script should see.
    return prompter.interactive;
  }
  const here = going.filter((entry) => paths.get(entry) !== "ci");
  const runs = shipRuns(
    await workflowJobs(
      context,
      going.filter((entry) => paths.get(entry) === "ci"),
    ),
  );
  const workflow = services.ciPipeline.shipWorkflow;
  const inPlace = here.filter(({ movedPast: elsewhere }) => !elsewhere);
  // Test versions all build before the first one ships, so a build that fails publishes nothing. A
  // `prepare` may write where the next unit's does, so it stays right before its own ship.
  const buildsFirst = context.release.step?.test === true && context.release.prepare === undefined;
  const steps: ShipStep[] = [
    ...(buildsFirst ? inPlace.flatMap((entry) => prepareStep(context, entry, built)) : []),
    ...here.flatMap((entry) =>
      entry.movedPast
        ? [fromCheckout(context, entry, going)]
        : [...(buildsFirst ? [] : prepareStep(context, entry, built)), ...jobSteps(context, entry)],
    ),
    ...runs.map((run) => ({
      label: `ship ${run.units.join(", ")} from ${run.ref} (${workflow})`,
      run: () =>
        dispatchShip(context, {
          ref: run.ref,
          destination: destinationOf(run.provider, environment),
          records: going
            .filter(({ unit }) => run.units.includes(unit.name))
            .map((entry) => recordOf(context, entry, "ci")),
        }),
      tags: going.filter(({ unit }) => run.units.includes(unit.name)).map(({ input }) => input.tag),
      unit: run.units.join(", "),
      stage: "ship" as const,
    })),
  ];
  const publishes = toDispatch.length > 0 ? await byCommit(context, toDispatch) : [];
  for (const { ref, entries } of publishes) {
    const names = entries.map(({ unit }) => unit.name);
    steps.push({
      label: `publish ${names.join(", ")} from ${ref} (${workflow})`,
      run: () =>
        dispatchShip(context, {
          ref,
          destination: publishTo,
          records: entries.map((entry) => recordOf(context, entry, "ci")),
        }),
      tags: entries.map(({ input }) => input.tag),
      unit: names.join(", "),
      stage: "ship",
    });
  }
  writePlan(context, environment, new Set(going.map(({ unit }) => unit.name)));
  const outcomes: Outcomes = new Map();
  const since = context.clock.now();
  // The build and the publish read the test version from package.json, put back right after.
  const putBack = context.release.step?.test
    ? writeVersions(context, testUnits(inPlace))
    : () => undefined;
  const shipped = await runShipSteps(context, steps, outcomes).finally(putBack);
  const landed = here.map((entry) => shippedOf(context, entry, entry.input.tag, environment));
  // One a person still approves is not out: its page does not have it yet.
  const pages = landed.flatMap(({ unit, page }, index) => {
    const entry = here[index];
    return page && entry && !approvalOf(entry) ? [[unit.name, page.url] as const] : [];
  });
  writeResult(context, environment, outcomes, new Map(pages));
  if (!shipped) return false;
  output.line();
  sayTriggered(context, going, environment);
  await runFollowUps(context, landed);
  await removeFinishedTries(
    context,
    here.map(({ unit, input }) => ({ unit: unit.name, tag: input.tag })),
  );
  sayRunnerFollowsUp(context, going.length - here.length);
  // One label per run dispatched, in dispatch order: the tags each ships, short.
  const names = [
    ...runs.map((run) =>
      going.filter(({ unit }) => run.units.includes(unit.name)).map(({ input }) => input.tag),
    ),
    ...publishes.map(({ entries }) => entries.map(({ input }) => input.tag)),
  ];
  const started = names.map((tags): StartedRun => ({
    name: runLabel(tags, "unit"),
    tags,
    environment,
    since,
  }));
  if (held && started.length > 0) await holdRuns(context, started, held);
  const watched = held !== undefined || started.length === 0 || (await watchRuns(context, started));
  // An upload made for a person to approve, here or by a run that went fine: its approval is waited
  // for the same way. Several steps shipped in turn follow their runs together afterwards, and wait
  // for no approval.
  if (held === undefined) {
    await watchApproval(
      context,
      (watched ? going : here).flatMap((entry) => {
        const approval = approvalOf(entry);
        return approval ? [{ unit: entry.unit, tag: entry.input.tag, approval }] : [];
      }),
      environment,
    );
  }
  output.line();
  return watched && !stuck;
};
