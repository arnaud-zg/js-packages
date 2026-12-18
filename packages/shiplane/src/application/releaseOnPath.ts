import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { Choice, Moves } from "../domain/nextMove";
import type { ReleaseContext } from "./context";
import type { UnitChoice } from "./pickUnits";
import type { PathView, UnitView } from "./readUnits";
import type { ReadTestReleases } from "./releaseToEntry";
import type { StartedRun } from "./watchRuns";
import { capitalized } from "../domain/environment";
import {
  isBehind,
  isLastTest,
  missingBefore,
  moveTo,
  promoteMoves,
  requiredBefore,
  startMoves,
  toUsers,
} from "../domain/nextMove";
import { releasedAs } from "../domain/testVersion";
import { ago, plural } from "../domain/words";
import { atStep } from "./atStep";
import { mayVersion } from "./openReleasePr";
import { fixedUnits, pickUnits } from "./pickUnits";
import { planShips } from "./planShips";
import { prepareRelease } from "./prepareRelease";
import { previousLooksWell } from "./previousLooksWell";
import { readUnits, sameCode, tagOf } from "./readUnits";
import { releaseToEntry } from "./releaseToEntry";
import { preflight } from "./requirements";
import { confirm, fail, listed, paint } from "./say";
import { sayReleased, shippedSince } from "./sayReleased";
import { shipTest } from "./shipStep";
import { askStepQuests, stepQuestsMet } from "./stepQuestsMet";
import { pullDefault } from "./steps";
import { afterShipContext, checkout, flowOf, isRegistry } from "./targets";
import { planTestVersions } from "./testVersions";
import { tryBranch } from "./tryBranch";
import { unattended } from "./unattended";
import { watchRuns } from "./watchRuns";

type Command = "start" | "promote";

export interface PathOptions {
  /** The step named with `--to`, over the one suggested. */
  to?: Environment;
  via?: DeployPath;
  /** Say what would run, and run nothing. */
  dryRun?: boolean;
}

const START = "pnpm shiplane";
const PROMOTE = "pnpm shiplane promote";
/** Names listed up to here; past it, counted. */
const NAMED = 3;

const lastOf = ({ flow }: PathView) => flow.path.at(-1) ?? flow.path[0];
const chosenOf = ({ units }: PathView, names: readonly string[]) =>
  units.filter(({ unit }) => names.includes(unit));

/** `api 1.3.0`, `api and sdk`, `10 packages`. */
const whatOf = (context: ReleaseContext, units: readonly UnitView[]) => {
  const [only] = units;
  if (units.length === 1 && only) return `${only.unit} ${only.next ?? ""}`.trim();
  if (units.length <= NAMED) return listed(units.map(({ unit }) => unit));
  const packages = units.every(({ source }) => isRegistry(context, source));
  return plural(units.length, packages ? "package" : "unit");
};

const nothing = ({ output }: ReleaseContext) => {
  output.line(paint("dim", "  Nothing shipped."));
  return true;
};

const sayNext = ({ output }: ReleaseContext, command: string) =>
  output.line(`  ${paint("bold", "Next:")} ${paint("cyan", command)}`);

/** The furthest step that runs a unit's code as it is now. */
const standsOn = ({ flow, current }: UnitView) =>
  [...flow.path].reverse().find((step) => current.includes(step));

/**
 * Releases start from main: elsewhere, the person tries the branch or switches. The run's result
 * when it ends here.
 */
const onDefaultBranch = async (
  context: ReleaseContext,
  via: DeployPath | undefined,
): Promise<ReleaseContext | boolean> => {
  const { output, prompter, services } = context;
  const [{ branch }, main] = await Promise.all([
    services.sourceControl.position(),
    services.sourceControl.defaultBranch(),
  ]);
  if (branch === main) return context;
  if (unattended(context)) {
    fail(context, `You're on ${branch}`, `releases start from ${main}.`, [
      `git switch ${main}`,
      "pnpm shiplane try",
    ]);
    return false;
  }
  const answer = await prompter.select(`You're on ${branch}. Releases start from ${main}.`, [
    { value: "try", label: "Try this branch" },
    { value: "switch", label: `Switch to ${main} and pull` },
  ]);
  if (answer === "try") return tryBranch(context, { via });
  if (answer === "switch") return (await pullDefault(context, main)) ?? false;
  output.line(paint("dim", "  Nothing ran."));
  return true;
};

/** Nothing to move: what already runs everything, and the command that goes on. */
const sayUpToDate = (context: ReleaseContext, view: PathView) => {
  const { output, progress } = context;
  const steps = new Set(view.units.flatMap((unit) => (unit.next ? (standsOn(unit) ?? []) : [])));
  const on = view.flow.path.filter((step) => steps.has(step));
  const where = on.length > 0 ? on : [lastOf(view)];
  progress.say(
    "resting",
    `${paint("green", "✓")} ${capitalized(listed(where))} ${where.length === 1 ? "runs" : "run"} everything on main.`,
  );
  if (on.length > 0)
    sayNext(context, on.some((step) => isLastTest(view.flow, step)) ? PROMOTE : START);
  if (on.length === 0) {
    output.line(
      `  ${paint("dim", "Queue a change first:")} ${paint("cyan", context.services.versioning.nextChange)}`,
    );
  }
  return true;
};

/** A ship still going stops everything: a second one never starts beside it. */
const isRunning = ({ units }: PathView) =>
  units.some(({ latest }) =>
    [...latest.values()].some(({ status, awaits }) => status === "in-progress" && !awaits),
  );

/** What a step got last of these units, when they all have the same version there. */
const lastThere = ({ clock }: ReleaseContext, units: readonly UnitView[], step: Environment) => {
  const runs = units.map((unit) => unit.runs.get(step));
  const [run] = runs;
  if (!run || runs.some((other) => other?.version !== run.version)) return "";
  return run.at ? `${run.version}, ${ago(new Date(run.at), clock.now())}` : run.version;
};

/** Nobody can pick the step, and shiplane never picks one: the commands that name it. */
const sayNameStep = (context: ReleaseContext, choices: readonly Choice[], command: Command) => {
  const last = flowOf(context).path.at(-1);
  // One that skips a step, or reaches users, needs a person: naming it would be refused too.
  const free = choices.filter(({ step, skips }) => skips.length === 0 && step !== last);
  const run = command === "start" ? START : PROMOTE;
  fail(
    context,
    "Which step?",
    `${listed(choices.map(({ step }) => step))} are possible: name one with --to.`,
    free.length > 0 ? free.map(({ step }) => `${run} --to ${step}`) : [run],
  );
};

/** Units that always release together count as one thing to pick. */
const groupsOf = async (context: ReleaseContext, units: readonly UnitView[]) => {
  const fixed = await fixedUnits(context);
  const groups = new Map<string, string[]>();
  for (const { unit } of units) {
    const at = fixed.findIndex((names) => names.includes(unit));
    const key = at < 0 ? unit : `fixed ${at}`;
    groups.set(key, [...(groups.get(key) ?? []), unit]);
  }
  return [...groups.values()];
};

/** Units with something new that cannot go now, greyed out with why. */
const heldBack = (view: PathView, offered: readonly UnitChoice[], to?: Environment): UnitChoice[] =>
  view.units
    .filter(
      // A version tagged already only waits for its own publish: nothing holds it back.
      ({ unit, next, finishing }) =>
        next !== null && !finishing && !offered.some(({ app }) => app === unit),
    )
    .map((unit) => {
      const before = to && missingBefore(unit, to);
      const why =
        to && unit.current.includes(to)
          ? `${to} runs it`
          : before
            ? `${before} runs it first`
            : `starts at ${unit.flow.path[0]}`;
      return { app: unit.unit, pending: false, kind: "held back", hint: why };
    });

/** Asks which units go to the step named with `--to`. Null when cancelled. */
const pick = async (
  context: ReleaseContext,
  view: PathView,
  { units, step, command }: { units: readonly UnitView[]; step: Environment; command: Command },
): Promise<readonly UnitView[] | null> => {
  const merged = units.some(({ finishing }) => finishing === "untagged");
  if (merged || unattended(context)) return units;
  const offered = units.map(({ unit }) => ({
    app: unit,
    pending: true,
    kind: "to release",
    hint: "",
  }));
  const picked = await pickUnits(
    context,
    `What do you want to ${command === "start" ? "release" : "promote"} to ${step}?`,
    {
      choices: [...offered, ...heldBack(view, offered, step)],
      groups: await fixedUnits(context),
    },
  );
  if (picked === null || picked.length === 0) return null;
  return units.filter(({ unit }) => picked.some(({ app }) => app === unit));
};

/** The moves of the picked units only. One that only joins others keeps the move it joined. */
const movesOf = (
  moves: Moves,
  picked: readonly UnitView[],
  find: typeof startMoves,
  flow: PathView["flow"],
): Moves => {
  const own = find(picked, flow);
  if (own.choices.length > 0) return own;
  const names = new Set(picked.map(({ unit }) => unit));
  const choices = moves.choices
    .map((choice) => ({ ...choice, units: choice.units.filter((unit) => names.has(unit)) }))
    .filter(({ units }) => units.length > 0);
  return { choices, selected: moves.selected };
};

/** What the last try at this step left, when it failed. */
const sayFailed = (
  context: ReleaseContext,
  units: readonly UnitView[],
  step: Environment,
): string[] =>
  units.flatMap(({ unit, next, latest }) => {
    const run = latest.get(step);
    if (run?.status !== "failed" || releasedAs(run.version) !== next) return [];
    const tag = tagOf(context, unit, run.version);
    const since = run.at ? ` ${ago(new Date(run.at), context.clock.now())}` : "";
    context.output.line(`  ${paint("red", "✗")} ${tag} failed on ${step}${since}`);
    return [tag];
  });

/** What the steps before hold, so the person sees what goes on. */
const sayStands = (context: ReleaseContext, units: readonly UnitView[]) => {
  const on = new Map<Environment, string[]>();
  for (const unit of units) {
    const step = standsOn(unit);
    const run = step && unit.runs.get(step);
    if (step && run)
      on.set(step, [...(on.get(step) ?? []), tagOf(context, unit.unit, run.version)]);
  }
  on.forEach((tags, step) => {
    const more = tags.length > NAMED ? ` and ${tags.length - NAMED} more` : "";
    context.output.line(
      `  ${paint("green", "✓")} ${step} runs ${tags.slice(0, NAMED).join(", ")}${more}`,
    );
  });
};

/** How the units do where they are, when their platform can tell; asks before going on when unwell. */
const looksWell = async (context: ReleaseContext, units: readonly UnitView[]) => {
  for (const step of new Set(units.flatMap((unit) => standsOn(unit) ?? []))) {
    const there = units.filter((unit) => standsOn(unit) === step);
    const versions = new Map(
      there.map((unit) => [unit.unit, unit.runs.get(step)?.version ?? unit.source.version]),
    );
    const at = atStep(context, step, versions);
    if (!(await previousLooksWell(at, new Set(versions.keys()), step))) return false;
  }
  return true;
};

/** The last word before anything ships: where users are, its name is typed; `--yes` never reaches them. */
const agree = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  { step, users, command }: { step: Environment; users: boolean; command: Command },
): Promise<boolean> => {
  const { output, prompter } = context;
  const what = whatOf(context, units);
  if (users) {
    if (unattended(context)) {
      fail(context, `${step} is where users are`, "a person types its name, --yes is not enough.", [
        command === "start" ? START : PROMOTE,
      ]);
      return false;
    }
    const verb = command === "start" ? "Release" : "Promote";
    return prompter.typed(`${verb} ${what} to ${step}? Type "${step}":`, step);
  }
  const failed = sayFailed(context, units, step);
  if (failed.length > 0) return confirm(context, `Ship ${what} to ${step} again?`, true);
  if (command === "promote") return confirm(context, `Promote ${what} to ${step}?`, true);
  if (!unattended(context) || context.options.yes) return true;
  output.line(paint("yellow", "Not a terminal: pass --yes to run it."));
  return false;
};

/**
 * Units a release to users would take along though a required step never ran them, or the person
 * picked another step for them: what they use moves, so their version moves with it.
 */
const draggedUntested = async (
  context: ReleaseContext,
  view: PathView,
  going: readonly UnitView[],
  elsewhere: ReadonlyMap<string, Environment>,
) => {
  const last = lastOf(view);
  const names = new Set(going.map(({ unit }) => unit));
  const untested = view.units.filter(
    (unit) =>
      !names.has(unit.unit) &&
      unit.next !== null &&
      (elsewhere.has(unit.unit) || missingBefore(unit, last) !== null),
  );
  if (untested.length === 0) return [];
  const { companions } = await prepareRelease(atStep(context, last), names);
  return companions.flatMap(({ app }) => {
    const unit = untested.find((entry) => entry.unit === app);
    if (!unit) return [];
    const picked = elsewhere.get(app);
    const missing = missingBefore(unit, last);
    if (picked) return [{ app, step: picked, why: `you picked ${picked} for it` }];
    return missing
      ? [{ app, step: missing, why: `${missing} is required and has not run it` }]
      : [];
  });
};

/** Each unit on the commit it was tested on, or on this one when it starts here. */
const withCommits = async (context: ReleaseContext, units: readonly UnitView[]) => {
  const { commit: head } = await checkout(context);
  return units.map((unit) => {
    const step = standsOn(unit);
    const commit = (step && unit.runs.get(step)?.commit) ?? head;
    return { unit: unit.source, next: unit.next ?? unit.source.version, commit };
  });
};

/** Units to ship, each on its commit, and the views they come from. */
interface Going {
  units: readonly UnitView[];
  ships: Awaited<ReturnType<typeof withCommits>>;
}

/**
 * What a step still misses. A fixed group whose ship stopped part way goes on at the same version:
 * only the units it left out ship, on the commit the others shipped from.
 */
const leftFor = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  step: Environment,
): Promise<Going> => {
  const ships = await withCommits(context, units);
  const done = new Set<string>();
  const commits = new Map<string, string>();
  for (const names of await groupsOf(context, units)) {
    const group = units.filter(({ unit }) => names.includes(unit));
    const there = group.filter(({ own }) => own.includes(step));
    const left = group.filter((unit) => !there.includes(unit));
    const runs = there.map((unit) => unit.runs.get(step));
    const [{ version, commit } = { version: "", commit: null }] = runs.flatMap((run) => run ?? []);
    if (left.length === 0 || !commit) continue;
    if (runs.some((run) => run?.version !== version || run.commit !== commit)) continue;
    const same = await Promise.all(left.map(({ source }) => sameCode(context, source, commit)));
    if (same.includes(false)) continue;
    const again = ships
      .filter(({ unit }) => left.some(({ source }) => source === unit))
      .map((ship) => ({ ...ship, commit }));
    // Its number may be spent, such as a publish cut off after npm took it: the group starts anew.
    const planned = await planTestVersions(context, step, again);
    if (planned.some((ship) => ship.version !== version)) continue;
    there.forEach(({ unit }) => done.add(unit));
    left.forEach(({ unit }) => commits.set(unit, commit));
    context.output.line(
      `  ${paint("green", "✓")} ${step} has ${version} of ${plural(there.length, "unit")} already: ${listed(left.map(({ unit }) => unit))} left`,
    );
  }
  return {
    units: units.filter(({ unit }) => !done.has(unit)),
    ships: ships
      .filter(({ unit }) => !done.has(unit.name))
      .map((ship) => ({ ...ship, commit: commits.get(ship.unit.name) ?? ship.commit })),
  };
};

/** `--dry-run`: what would go where, then every command it would run. */
const rehearse = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  { step, users }: { step: Environment; users: boolean },
) => {
  const versions = users
    ? units.map(({ unit, next, source }) => ({ name: unit, version: next ?? source.version }))
    : (await planTestVersions(context, step, (await leftFor(context, units, step)).ships)).map(
        ({ unit, version }) => ({ name: unit.name, version }),
      );
  const named = new Map(versions.map(({ name, version }) => [name, version]));
  versions.forEach(({ name, version }) =>
    context.output.line(`  ${tagOf(context, name, version)} would ship to ${step}`),
  );
  await askStepQuests(context, units, step);
  if (users && units.some(({ finishing }) => !finishing)) {
    context.output.line(paint("dim", `  after its release PR merges, and you type "${step}"`));
  }
  await planShips(atStep(context, step, named), step, {
    units: new Set(named.keys()),
    planned: true,
  });
  return true;
};

/** Units and the step picked for them. */
interface Destination {
  step: Environment;
  units: readonly UnitView[];
}

/** A destination checked and agreed to: all that is left is to ship. */
interface Agreed extends Going {
  step: Environment;
  users: boolean;
}

/** Checks one destination and asks the last word; the run's result when it ends here. */
const agreeTo = async (
  context: ReleaseContext,
  view: PathView,
  {
    destination: { step, units: picked },
    elsewhere,
    command,
  }: {
    destination: Destination;
    elsewhere: ReadonlyMap<string, Environment>;
    command: Command;
  },
): Promise<Agreed | boolean> => {
  const users = step === lastOf(view);
  const dragged = users ? await draggedUntested(context, view, picked, elsewhere) : [];
  const [first] = dragged;
  if (first) {
    const names = listed(dragged.map(({ app }) => app));
    fail(context, `${names} would go too`, `it uses what you release, and ${first.why}.`, [
      `${START} --to ${first.step}`,
    ]);
    return false;
  }
  sayStands(context, picked);
  const ready = (await looksWell(context, picked)) && (await stepQuestsMet(context, picked, step));
  if (!ready) return unattended(context) ? false : nothing(context);
  const going = users ? { units: picked, ships: [] } : await leftFor(context, picked, step);
  if (!(await agree(context, going.units, { step, users, command }))) {
    // Refused with nobody to ask is a failure a script should see.
    return unattended(context) ? false : nothing(context);
  }
  return { ...going, step, users };
};

const shipAgreed = async (
  context: ReleaseContext,
  { step, users, units, ships }: Agreed,
  {
    via,
    held,
    testReleases,
  }: { via?: DeployPath; held?: StartedRun[]; testReleases: ReadTestReleases },
) => {
  const names = new Set(units.map(({ unit }) => unit));
  if (users)
    return releaseToEntry(atStep(context, step), { via, scope: names, held, testReleases });
  if (!(await preflight(context, names))) return false;
  return shipTest(context, step, { units: ships, via, held });
};

/**
 * Ships the units to the step picked for each: a test version, or the release itself on the last
 * one. Everything is checked and agreed to before anything ships, and users come last. With several
 * steps, the runs each starts on CI go on together, all followed once the last one started.
 */
const go = async (
  context: ReleaseContext,
  view: PathView,
  {
    destinations,
    command,
    via,
    dryRun = false,
  }: PathOptions & { destinations: readonly Destination[]; command: Command },
): Promise<boolean> => {
  const at = ({ step }: Destination) => view.flow.path.indexOf(step);
  const ordered = [...destinations].sort((left, right) => at(left) - at(right));
  if (dryRun) {
    for (const { step, units } of ordered) {
      await rehearse(context, units, { step, users: step === lastOf(view) });
    }
    return true;
  }
  const agreed: Agreed[] = [];
  for (const destination of ordered) {
    const others = ordered.filter((other) => other !== destination);
    const elsewhere = new Map(
      others.flatMap(({ step, units }) => units.map(({ unit }) => [unit, step] as const)),
    );
    const answer = await agreeTo(context, view, { destination, elsewhere, command });
    if (typeof answer === "boolean") return answer;
    agreed.push(answer);
  }
  const shipping = { ...context, options: { ...context.options, agreed: true } };
  const held: StartedRun[] | undefined = agreed.length > 1 ? [] : undefined;
  const steps = agreed.map(({ step }) => step);
  const tests = agreed.filter(({ users }) => !users).map(({ step }) => step);
  const testReleases: ReadTestReleases = async () => {
    const shipped = tests.length > 0 ? await shippedSince(context, view, tests) : [];
    return new Map(
      shipped
        .filter(({ run }) => run.status === "success")
        .map(({ view: { unit }, step, run }) => [unit, { step, version: run.version }]),
    );
  };
  let started = true;
  for (const [index, destination] of agreed.entries()) {
    if (index > 0) {
      const what = whatOf(context, destination.units);
      context.output.line(`  ${paint("bold", "Now:")} ${what} to ${destination.step}`);
    }
    if (await shipAgreed(shipping, destination, { via, held, testReleases })) continue;
    agreed
      .slice(index + 1)
      .forEach(({ step, units }) =>
        context.output.line(
          paint("yellow", `  Not started: ${whatOf(context, units)} to ${step}.`),
        ),
      );
    started = false;
    break;
  }
  const followed = !held || held.length === 0 || (await watchRuns(shipping, held));
  if (!started || !followed) return false;
  await sayReleased(context, await shippedSince(context, view, steps), lastOf(view));
  if (agreed.every(({ users }) => !users)) {
    const ready = agreed.some(({ step, units }) =>
      units.some(({ flow }) => isLastTest(flow, step)),
    );
    sayNext(context, ready ? PROMOTE : START);
  }
  return true;
};

/** `--to`: the step named, unless a required one before it has not run this code. */
const goTo = async (
  context: ReleaseContext,
  view: PathView,
  { command, ...options }: PathOptions & { to: Environment; command: Command },
): Promise<boolean> => {
  const { to } = options;
  const { units, skips, blockedBy } = moveTo(view.units, view.flow, to);
  if (units.length === 0 && blockedBy) {
    const required = view.flow.path.filter((step) =>
      view.units.some((unit) => unit.next !== null && requiredBefore(unit, to).includes(step)),
    );
    fail(context, `Can't go to ${to} yet`, `${whyRequired(required)}.`);
    exampleTo(required, to).forEach((line) => context.output.line(paint("dim", `    ${line}`)));
    return false;
  }
  if (units.length === 0) {
    context.progress.say(
      "resting",
      `${paint("green", "✓")} ${capitalized(to)} runs everything on main.`,
    );
    return true;
  }
  const going = chosenOf(view, units);
  if (skips.length > 0 && !options.dryRun) {
    const what = whatOf(context, going);
    if (unattended(context)) {
      fail(context, `Can't skip ${listed(skips)}`, "a person agrees to it, --yes is not enough.", [
        `${START} --to ${skips[0] ?? to}`,
      ]);
      return false;
    }
    const agreed = await context.prompter.confirm(
      `Skip ${listed(skips)}? ${what} ${going.length === 1 ? "was" : "were"} never tested there.`,
      false,
    );
    if (!agreed) return nothing(context);
  }
  const picked = options.dryRun
    ? going
    : await pick(context, view, { units: going, step: to, command });
  if (picked === null) return nothing(context);
  return go(context, view, { ...options, destinations: [{ step: to, units: picked }], command });
};

/** The pull requests main gained since a step ran these units; their subjects when it has none. */
const changesSince = async (context: ReleaseContext, units: readonly UnitView[]) => {
  const { subjectsReaching } = afterShipContext(context);
  const subjects = new Set<string>();
  for (const { source, flow, reached, runs } of units) {
    const step = [...flow.path].reverse().find((name) => reached.includes(name));
    const commit = step && runs.get(step)?.commit;
    if (!commit) continue;
    const found = await subjectsReaching(source, commit, "HEAD").catch(() => []);
    found.forEach((subject) => subjects.add(subject));
  }
  return [...subjects]
    .map((subject) => /\(#(\d+)\)\s*$/.exec(subject)?.[1])
    .map((number) => (number ? `#${number}` : ""));
};

/** The next version changed while the release was under way: a bigger change was merged. */
const sayNewVersion = ({ output }: ReleaseContext, units: readonly UnitView[]) => {
  const said = new Set<string>();
  for (const { next, reached, runs } of units) {
    const step = reached.at(-1);
    const before = step && releasedAs(runs.get(step)?.version ?? "");
    if (!next || !before || before === next || said.has(`${before} ${next}`)) continue;
    said.add(`${before} ${next}`);
    output.line(`  The next version is now ${next}, not ${before}.`);
  }
};

/** `staging is required first`. */
const whyRequired = (required: readonly Environment[]) =>
  `${listed(required)} ${required.length === 1 ? "is" : "are"} required first`;

/** How to get to `step` through the required ones, and what to write to be allowed past them. */
const exampleTo = (required: readonly Environment[], step: Environment) => [
  `Example: ${[...required, step].map((name) => `${START} --to ${name}`).join(", then ")}`,
  `To allow skipping, in releasePath: ${required.map((name) => `{ name: "${name}", optional: true }`).join(", ")}`,
];

/** Promote has nothing for users yet: what main has that no step ran, and the command that goes on. */
const sayNotReady = async (context: ReleaseContext, view: PathView) => {
  const last = lastOf(view);
  const behind = view.units.filter(isBehind);
  if (behind.length > 0) {
    const changes = await changesSince(context, behind);
    const named = changes.filter(Boolean);
    const what = changes.length > 0 ? plural(changes.length, "change") : "the last changes";
    context.output.line(
      `  ${paint("yellow", "!")} No step ran ${what} of main${named.length > 0 ? `: ${named.join(", ")}` : ""}`,
    );
  }
  const required = view.flow.path.filter((step) =>
    view.units.some((unit) => unit.next !== null && requiredBefore(unit, last).includes(step)),
  );
  const why = required.length > 0 ? `${whyRequired(required)}.` : "no step runs what is new.";
  const example = required.length > 0 ? exampleTo(required, last) : [];
  if (unattended(context)) {
    fail(context, `Nothing can go to ${last} yet`, why, [START]);
    example.forEach((line) => context.output.line(paint("dim", `    ${line}`)));
    return false;
  }
  context.output.line(`  Nothing can go to ${last} yet: ${why}`);
  example.forEach((line) => context.output.line(paint("dim", `    ${line}`)));
  sayNext(context, START);
  return true;
};

/** Units that go together, and the steps they can go to. */
interface Offer {
  units: readonly string[];
  choices: readonly Choice[];
}

/**
 * What can go where: what is new on main, and what a step runs already. For `promote`, only what
 * can go to users.
 */
const offersOf = async (
  context: ReleaseContext,
  view: PathView,
  command: Command,
): Promise<Offer[]> => {
  const { units, flow } = view;
  const finds = command === "start" ? [startMoves, promoteMoves] : [promoteFind(view)];
  const found = finds.map((find) => ({ find, moves: find(units, flow) }));
  const names = found.flatMap(({ moves }) => moves.choices.flatMap((choice) => choice.units));
  const groups = await groupsOf(context, chosenOf(view, names));
  return groups.flatMap((group) => {
    const choices = found
      .map(({ find, moves }) => movesOf(moves, chosenOf(view, group), find, flow).choices)
      .find(({ length }) => length > 0);
    return choices ? [{ units: group, choices }] : [];
  });
};

/** What has nothing to run first goes to users straight from main, with `promote` too. */
const promoteFind =
  ({ flow: { path } }: PathView): typeof startMoves =>
  (units, flow) =>
    toUsers((path.length === 1 ? startMoves : promoteMoves)(units, flow), flow);

/** Asks what goes, and where, in one tree. Null when cancelled or when nothing is picked. */
const askWhatAndWhere = async (
  context: ReleaseContext,
  view: PathView,
  { offers, command }: { offers: readonly Offer[]; command: Command },
): Promise<Destination[] | null> => {
  const last = lastOf(view);
  const choices = offers.flatMap(({ units: names, choices: moves }) =>
    chosenOf(view, names).map((unit): UnitChoice => {
      const on = standsOn(unit);
      const choice = {
        app: unit.unit,
        pending: true,
        kind: "to release",
        hint: on ? `on ${on}` : "",
      };
      // Promote only goes to users: its question says where.
      return command === "promote"
        ? choice
        : {
            ...choice,
            steps: [
              ...moves.map((move) => stepOf(context, view, { move, names })),
              ...blockedSteps(chosenOf(view, names), moves),
            ],
          };
    }),
  );
  const picked = await pickUnits(
    context,
    command === "start"
      ? "What do you want to release, and where?"
      : `What do you want to promote to ${last}?`,
    {
      choices: command === "start" ? [...choices, ...heldBack(view, choices)] : choices,
      groups: offers.map(({ units }) => units),
    },
  );
  if (picked === null || picked.length === 0) return null;
  const byStep = new Map<Environment, string[]>();
  for (const { units: names, choices: moves } of offers) {
    const answer = picked.find(({ app }) => names.includes(app));
    if (!answer) continue;
    const step = command === "start" ? answer.step : last;
    const move = moves.find((choice) => choice.step === step);
    if (move) byStep.set(move.step, [...(byStep.get(move.step) ?? []), ...move.units]);
  }
  return [...byStep].map(([step, names]) => ({ step, units: chosenOf(view, names) }));
};

/** The steps these units can't go to yet, shown with the required ones to go through first. */
const blockedSteps = (units: readonly UnitView[], moves: readonly Choice[]) => {
  const [first] = units;
  const path: readonly Environment[] = first?.flow.path ?? [];
  return path.flatMap((step) => {
    const required = path.filter((name) =>
      units.some((unit) => requiredBefore(unit, step).includes(name)),
    );
    if (required.length === 0 || moves.some((move) => move.step === step)) return [];
    return [
      {
        value: step,
        label: step,
        disabled: true,
        hint: `not yet: ${whyRequired(required)}`,
        example: exampleTo(required, step),
      },
    ];
  });
};

/** One step in the list: what it got last, what going there means, who goes when not all do. */
const stepOf = (
  context: ReleaseContext,
  view: PathView,
  { move, names }: { move: Choice; names: readonly string[] },
) => ({
  value: move.step,
  label: move.step,
  hint: [
    lastThere(context, chosenOf(view, move.units), move.step),
    move.why,
    move.units.length < names.length ? listed(move.units) : "",
  ]
    .filter(Boolean)
    .join(" · "),
});

/** With nobody to ask, or a merged release that goes on whole: one step for everything. */
const goWhole = async (
  context: ReleaseContext,
  view: PathView,
  { command, ...options }: PathOptions & { command: Command },
): Promise<boolean> => {
  const find = command === "start" ? startMoves : promoteFind(view);
  const { choices, selected } = find(view.units, view.flow);
  const choice = choices.find(({ step }) => step === selected);
  if (!choice) return sayNothingToMove(context, view, command);
  // A rehearsal ships nothing: it shows the suggestion.
  if (!options.dryRun && unattended(context) && (choices.length > 1 || choice.skips.length > 0)) {
    sayNameStep(context, choices, command);
    return false;
  }
  const destination = { step: choice.step, units: chosenOf(view, choice.units) };
  // Where users are, --yes is refused further on: nothing to say before it.
  const picked = !options.dryRun && context.options.yes && choice.step !== lastOf(view);
  if (picked && !(await sayChosen(context, destination))) return nothing(context);
  return go(context, view, { ...options, destinations: [destination], command });
};

const WAIT_MS = 5_000;

/**
 * --yes picked the step: it says where it goes, and in a terminal waits for Esc a moment, so a
 * person who sees it is wrong stops it. False when they did.
 */
const sayChosen = async (context: ReleaseContext, { step, units }: Destination) => {
  const { output, prompter, options } = context;
  output.line(
    `  ${paint("bold", "→")} Going to ${step}: ${whatOf(context, units)}, the only step possible`,
  );
  if (!prompter.interactive || options.ci) return true;
  const key = await prompter.waitForKey(`Starts at ${WAIT_MS / 1000}s, Esc to stop`, WAIT_MS, [
    "escape",
  ]);
  return key !== "escape";
};

const sayNothingToMove = (context: ReleaseContext, view: PathView, command: Command) => {
  const { units, flow } = view;
  const moves = [startMoves, promoteMoves].flatMap((find) => find(units, flow).choices);
  return command === "promote" && moves.length > 0
    ? sayNotReady(context, view)
    : sayUpToDate(context, view);
};

/** Asks what goes where, then ships it. */
const move = async (
  context: ReleaseContext,
  command: Command,
  options: PathOptions,
): Promise<boolean> => {
  const ready = await onDefaultBranch(context, options.via);
  if (typeof ready === "boolean") return ready;
  if (!options.dryRun && !(await mayVersion(ready))) return false;
  const view = await ready.progress.during(
    "Reading what changed, and what each step runs",
    "thinking",
    () => readUnits(ready),
  );
  if (view === null) return false;
  // Checking a ship in progress closes its record: a dry run leaves it as it is.
  const settled =
    options.dryRun || !isInProgress(view) ? view : await readUnits(ready, { settle: "ask" });
  if (settled === null) return false;
  if (!options.dryRun && isRunning(settled)) return true;
  if (options.to !== undefined)
    return goTo(ready, settled, { ...options, to: options.to, command });
  const merged = settled.units.some(({ finishing }) => finishing === "untagged");
  if (command === "start") sayNewVersion(ready, settled.units);
  if (options.dryRun || merged || unattended(ready))
    return goWhole(ready, settled, { ...options, command });
  const offers = await offersOf(ready, settled, command);
  if (offers.length === 0) return sayNothingToMove(ready, settled, command);
  const destinations = await askWhatAndWhere(ready, settled, { offers, command });
  if (destinations === null) return nothing(ready);
  return go(ready, settled, { ...options, destinations, command });
};

const isInProgress = ({ units }: PathView) =>
  units.some(({ latest }) => [...latest.values()].some(({ status }) => status === "in-progress"));

/** `shiplane`: asks what to ship and to which step: what is new on main, or what a step runs. */
export const startRelease = (context: ReleaseContext, options: PathOptions = {}) =>
  move(context, "start", options);

/** `shiplane promote`: the same for what can go to users only. */
export const promoteRelease = (context: ReleaseContext, options: PathOptions = {}) =>
  move(context, "promote", options);
