import type { OnDefault } from "../domain/branchRelease";
import type { DeployPath } from "../domain/deploys";
import type { OpenPr } from "../domain/releasePr";
import type { Channel } from "../domain/testChannel";
import type { BranchPlan, Here } from "./branchPublish";
import type { ReleaseContext } from "./context";
import { branchChoice, tagWords } from "../domain/branchRelease";
import { channelFor, channelProblem, isNumbered } from "../domain/testChannel";
import { plural } from "../domain/words";
import { pathLabel } from "./askPath";
import { planBranch, printPlan, publishBranch } from "./branchPublish";
import { CodeAsked } from "./codeAsked";
import { appsOnBranch, deployOnBranch } from "./deployOnBranch";
import { ciBlocked, publishRoute } from "./publishRoute";
import { releaseToEntry } from "./releaseToEntry";
import { fail, paint, reasonOf } from "./say";
import { pullDefault, runSteps } from "./steps";
import { isRegistry } from "./targets";
import { watchRuns } from "./watchRuns";

const whereHere = async ({ services }: ReleaseContext): Promise<Here> => {
  const [{ branch, head, originMain }, defaultBranch] = await Promise.all([
    services.sourceControl.position(),
    services.sourceControl.defaultBranch(),
  ]);
  return { branch, head, defaultBranch, originMain };
};

const refuseDirty = (context: ReleaseContext) => {
  fail(
    context,
    "Uncommitted changes",
    "commit or stash them first, a test version publishes the commit you are on.",
  );
  return false;
};

const printOthers = ({ output, release }: ReleaseContext, others: readonly string[]) => {
  const why = release.deployOnBranch
    ? "does not deploy from a branch here"
    : "test release not available yet: npm packages only";
  others.forEach((name) => output.line(`  ${paint("dim", "–")} ${name}  ${paint("dim", why)}`));
};

const nothingToPublish = ({ progress, services }: ReleaseContext, plan: BranchPlan) => {
  const why =
    plan.others.length > 0
      ? "nothing to publish: no pending unit is an npm package"
      : `nothing pending: a test release publishes what the changesets release, add one with ${services.versioning.nextChange}`;
  progress.say("resting", why);
  return true;
};

/**
 * In a terminal, with more than one package pending, the person keeps the ones to test, all
 * offered; null on cancel. Otherwise the plan as it is.
 */
const pickPackages = async (
  { prompter }: ReleaseContext,
  plan: BranchPlan,
): Promise<BranchPlan | null> => {
  if (plan.publish.length < 2) return plan;
  const names = plan.publish.map(({ unit }) => unit.name);
  const kept = await prompter.multiselect(
    "Which pending packages get a test release?",
    plan.publish.map(({ unit, version }) => ({
      value: unit.name,
      label: unit.name,
      hint: version,
    })),
    names,
  );
  if (kept === null || kept.length === 0) return null;
  return { ...plan, publish: plan.publish.filter(({ unit }) => kept.includes(unit.name)) };
};

const whatPublishes = ({ publish }: BranchPlan) => {
  const [only] = publish;
  return publish.length === 1 && only ? only.version : plural(publish.length, "package");
};

/** The person picks a test release or the real one from the default branch; null on cancel. */
const askHow = ({ prompter }: ReleaseContext, { here, plan }: { here: Here; plan: BranchPlan }) =>
  prompter.select(
    `You're on ${here.branch}, not ${here.defaultBranch}.`,
    [
      {
        value: "publish",
        label: "Publish a test release",
        hint: `${whatPublishes(plan)} → ${tagWords(plan.tag)}`,
      },
      {
        value: "switch",
        label: `Switch to ${here.defaultBranch}`,
        hint: `git switch ${here.defaultBranch} && git pull, then the real release`,
      },
    ],
    "publish",
  );

/** Switches to the default branch, pulls it, then runs the real release from there. */
const switchAndRelease = async (
  context: ReleaseContext,
  { defaultBranch }: Here,
  via: DeployPath | undefined,
) => {
  const pulled = await pullDefault(context, defaultBranch);
  if (!pulled) return false;
  return releaseToEntry(pulled, { via });
};

/** What the test version publishes on the channel; null, said, when its registry cannot say. */
const planOn = async (context: ReleaseContext, here: Here, channel: Channel) => {
  try {
    return await planBranch(context, { here, channel });
  } catch (error) {
    fail(context, `Cannot number ${channel}`, reasonOf(error));
    return null;
  }
};

/** The named packages of the plan, all of it when none is named. */
const onlyNamed = (plan: BranchPlan, names: readonly string[]): BranchPlan =>
  names.length === 0
    ? plan
    : { ...plan, publish: plan.publish.filter(({ unit }) => names.includes(unit.name)) };

/** Starts the ship workflow on the branch itself: the environment's branch rules apply to it. */
const dispatchTest = async (
  context: ReleaseContext,
  { here, plan }: { here: Here; plan: BranchPlan },
) => {
  const { ciPipeline } = context.services;
  const units = plan.publish.map(({ unit }) => unit.name).join(" ");
  const since = context.clock.now();
  const done = await runSteps(context, [
    {
      label: `start ${ciPipeline.shipWorkflow} on ${here.branch}, to ${plan.channel}`,
      run: () =>
        ciPipeline.dispatch(
          ciPipeline.shipWorkflow,
          here.branch,
          { units, environment: plan.channel },
          { direct: true },
        ),
    },
  ]);
  if (!done) return false;
  return watchRuns(context, { workflow: ciPipeline.shipWorkflow, since, count: 1 });
};

/** What the person is asked before a test version, and how it goes. */
interface TestRun {
  here: Here;
  pr: OpenPr | null;
  ask: boolean;
  /** Ask which pending packages to keep. */
  pick: boolean;
  channel: Channel;
  via: DeployPath | undefined;
}

/** Publishes the plan's packages; "stopped" when the person cancelled or switched to the release. */
const publishPackages = async (
  context: ReleaseContext,
  plan: BranchPlan,
  { here, pr, ask, pick, channel, via }: TestRun,
): Promise<boolean | "stopped"> => {
  const answer = ask ? await askHow(context, { here, plan }) : "publish";
  if (answer === "switch") return (await switchAndRelease(context, here, via)) && "stopped";
  const picked = answer === null ? null : pick ? await pickPackages(context, plan) : plan;
  const route =
    picked &&
    (await publishRoute(context, {
      environment: channel,
      ref: here.branch,
      head: here.head,
      what: whatPublishes(picked),
      via,
    }));
  if (picked === null || route === null) {
    context.progress.say("resting", paint("dim", "Nothing ran."));
    return "stopped";
  }
  if (route === "refused") return false;
  if (route === "ci") return dispatchTest(context, { here, plan: picked });
  let failure: unknown;
  const published = await publishBranch(context, { here, pr, plan: picked }, (error) => {
    failure = error;
  });
  if (published || !(failure instanceof CodeAsked)) return published;
  return handOff(context, { here, plan: picked });
};

/**
 * npm wanted a one-time code here, which nobody can type into a publish: the CI pipeline signs in
 * without one. Asked in a terminal, taken under --yes, said otherwise. False when it stays failed.
 */
const handOff = async (
  context: ReleaseContext,
  { here, plan }: { here: Here; plan: BranchPlan },
) => {
  const { output, prompter, options, services } = context;
  const blocked = await ciBlocked(context, {
    environment: plan.channel,
    ref: here.branch,
    head: here.head,
    what: whatPublishes(plan),
  });
  if (blocked) {
    output.line(
      `  ${paint("dim", `· ${blocked}: run it again with a fresh npm code, which lasts about 30 seconds:`)}`,
    );
    output.line(
      `    ${paint("cyan", `NPM_CONFIG_OTP=<code> shiplane test-release ${plan.channel}`)}`,
    );
    return false;
  }
  const where = pathLabel(services.ciPipeline, "ci");
  const go =
    options.yes ||
    (prompter.interactive && (await prompter.confirm(`Publish from ${where} instead?`, true)));
  if (!go) {
    output.line(`  ${paint("dim", `· ${where} publishes without a code:`)}`);
    output.line(`    ${paint("cyan", `shiplane test-release ${plan.channel} --via ci`)}`);
    return false;
  }
  return dispatchTest(context, { here, plan });
};

/** Plans the test version, then publishes its packages and deploys its apps, or only shows them. */
const runTest = async (
  context: ReleaseContext,
  { dryRun, units, ...run }: TestRun & { dryRun: boolean; units: readonly string[] },
) => {
  if (!dryRun && !(await context.services.sourceControl.isClean())) return refuseDirty(context);
  const { here, channel } = run;
  const planned = await planOn(context, here, channel);
  if (!planned) return false;
  const plan = onlyNamed(planned, units);
  // Apps go with a snapshot, what a branch publishes; named packages go alone.
  const apps =
    isNumbered(channel) || units.length > 0
      ? []
      : appsOnBranch(context, { here, pending: plan.others });
  const deploying = apps.map(({ name }) => name);
  printOthers(
    context,
    plan.others.filter((name) => !deploying.includes(name)),
  );
  if (plan.publish.length === 0 && apps.length === 0) return nothingToPublish(context, plan);
  if (dryRun) {
    if (plan.publish.length > 0) printPlan(context, plan);
    deploying.forEach((name) =>
      context.output.line(`  ${name}  would deploy to ${context.release.deployOnBranch} (dry run)`),
    );
    return true;
  }
  const published = plan.publish.length === 0 || (await publishPackages(context, plan, run));
  if (published !== true) return published === "stopped";
  return deployOnBranch(context, { here, apps });
};

/** Why this repository does not publish on a channel, as its config says; null when it does. */
const channelRefused = ({ channels, onBranch }: ReleaseContext["release"], channel: Channel) => {
  if (!isNumbered(channel)) {
    return onBranch === false ? "publishPackages.onBranch is false" : null;
  }
  return channels && !channels.includes(channel)
    ? `publishPackages.channels is ${channels.join(", ")}`
    : null;
};

/**
 * `shiplane` where it runs: on the default branch, the real release; elsewhere, or for `shiplane
 * test-release`, a test version of the npm packages the pending changesets release, on the branch's
 * channel (a snapshot unless `testRelease` says otherwise), commented on its pull request when it
 * has one. False when refused or failed.
 */
export const branchRelease = async (
  context: ReleaseContext,
  {
    onDefault,
    channel: picked,
    dryRun = false,
    units = [],
    via,
  }: {
    onDefault: OnDefault;
    /** The channel for this run, over the one `testRelease` gives the branch. */
    channel?: string;
    /** Show what would publish, at which versions and tag, and publish nothing. */
    dryRun?: boolean;
    /** Only these packages, of the pending ones. */
    units?: readonly string[];
    /** Where it publishes from, over the config's `via`; asked when neither says. */
    via?: DeployPath;
  },
): Promise<boolean> => {
  const problem = picked === undefined ? null : channelProblem(picked);
  if (problem) {
    fail(context, "Not a channel", problem);
    return false;
  }
  const packages = context.release.units
    .filter((unit) => isRegistry(context, unit))
    .map(({ name }) => name);
  const unknown = units.filter((name) => !packages.includes(name));
  if (unknown.length > 0) {
    fail(context, `Not a package: ${unknown.join(", ")}`, `known: ${packages.join(", ")}`);
    return false;
  }
  const here = await whereHere(context);
  const choice = branchChoice({
    onDefaultBranch: here.branch === here.defaultBranch,
    onDefault,
    yes: context.options.yes,
    interactive: context.prompter.interactive,
  });
  if (choice === "release") return releaseToEntry(context, { via });
  const channel = picked ?? channelFor(here.branch, context.release.testRelease);
  const refused = channelRefused(context.release, channel);
  if (refused) {
    fail(context, `${channel} is not published here`, refused);
    return false;
  }
  const pr = dryRun ? null : await context.services.codeHost.prForBranch(here.branch);
  // A channel named on the command line is the answer: nothing left to ask.
  const ask = choice === "ask" && picked === undefined && !dryRun;
  const pick =
    units.length === 0 && context.prompter.interactive && !context.options.yes && !dryRun;
  return runTest(context, { here, pr, ask, pick, channel, dryRun, units, via });
};
