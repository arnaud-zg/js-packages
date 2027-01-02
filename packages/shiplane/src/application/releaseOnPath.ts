import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { Choice, Moves } from "../domain/nextMove";
import type { ReleaseContext } from "./context";
import type { UnitChoice } from "./pickUnits";
import type { Promotion } from "./promote";
import type { PathView, UnitView } from "./readUnits";
import type { ReadTestReleases } from "./releaseToEntry";
import type { StartedRun } from "./watchRuns";
import { capitalized, releaseStepOf } from "../domain/environment";
import {
  isBehind,
  moveTo,
  promoteMoves,
  readyFor,
  requiredBefore,
  startMoves,
} from "../domain/nextMove";
import { releasedAs } from "../domain/testVersion";
import { ago, plural } from "../domain/words";
import { atStep } from "./atStep";
import { namesAllNeeded, neededBy } from "./neededUnits";
import { mayVersion } from "./openReleasePr";
import { fixedUnits, pickUnits } from "./pickUnits";
import { planShips } from "./planShips";
import { prepareRelease } from "./prepareRelease";
import { previousLooksWell } from "./previousLooksWell";
import { atPromotion, isNext, namedPromotions, sayGoesBack, shipPromotions } from "./promote";
import { readUnits, sameCode, tagOf } from "./readUnits";
import { releaseToEntry } from "./releaseToEntry";
import { preflight } from "./requirements";
import { confirm, fail, listed, paint } from "./say";
import { sayReleased, shippedSince } from "./sayReleased";
import { shipTest } from "./shipStep";
import { askStepQuests, stepQuestsMet } from "./stepQuestsMet";
import { pullDefault } from "./steps";
import { afterShipContext, checkout, flowOf, isRegistry, unitPath } from "./targets";
import { planTestVersions } from "./testVersions";
import { tryBranch } from "./tryBranch";
import { unattended } from "./unattended";
import { watchRuns } from "./watchRuns";
import { broughtBy, movingIn } from "./withLinked";

type Command = "start" | "promote";

export interface PathOptions {
  /** Units named, or one exact version of each such as `site@1.2.0`; for `promote`. */
  units?: readonly string[];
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

/** The version a unit has once it goes to `step`: the one ready for it, else the one main makes. */
const versionFor = (unit: UnitView, step: Environment) =>
  readyFor(unit, step)?.version ?? unit.next ?? unit.source.version;

/** `api 1.3.0`, `api and sdk`, `10 packages`. */
const whatOf = (context: ReleaseContext, units: readonly UnitView[], step: Environment) => {
  const [only] = units;
  if (units.length === 1 && only) return `${only.unit} ${versionFor(only, step)}`;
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

/** The furthest optional step that runs a unit's code as it is now. */
const standsOn = ({ flow, current }: UnitView) =>
  [...flow.path].reverse().find((step) => current.includes(step));

/** Where a unit comes from on its way to `step`: the step that runs what goes there. */
const comesFrom = (unit: UnitView, step: Environment) =>
  readyFor(unit, step)?.from ?? standsOn(unit);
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

/** Nothing new on main: what runs everything, and the command that goes on. */
const sayUpToDate = (context: ReleaseContext, view: PathView) => {
  const { output, progress } = context;
  const ready = new Set(view.units.flatMap((unit) => unit.ready.map(({ from }) => from)));
  const on = view.flow.path.filter((step) => ready.has(step));
  const where = on.length > 0 ? on : [lastOf(view)];
  progress.say(
    "resting",
    `${paint("green", "✓")} ${capitalized(listed(where))} ${where.length === 1 ? "runs" : "run"} everything on main.`,
  );
  if (on.length > 0) sayNext(context, PROMOTE);
  else {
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
  // One that reaches users needs a person: naming it would be refused too.
  const free = choices.filter(({ step }) => step !== last);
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
      const before = to && requiredBefore(unit, to).at(-1);
      const why =
        to && unit.current.includes(to)
          ? `${to} runs it`
          : before
            ? `${before} runs it first`
            : `starts at ${unit.flow.path[0]}`;
      return { app: unit.unit, pending: false, kind: "held back", hint: why };
    });

/** What picking each unit picks too. Promoting takes tags that are there: no changeset links them. */
const bringing = (context: ReleaseContext, view: PathView, command: Command) =>
  broughtBy(context, command === "start" ? movingIn(view) : new Set());

/** Asks which units go to the step named with `--to`. Null when cancelled. */
const pick = async (
  context: ReleaseContext,
  view: PathView,
  { units, step, command }: { units: readonly UnitView[]; step: Environment; command: Command },
): Promise<readonly UnitView[] | null> => {
  const merged = units.some(({ finishing }) => finishing === "untagged");
  if (merged || unattended(context)) return units;
  const brought = await bringing(context, view, command);
  const offered = units.map(({ unit }) => ({
    app: unit,
    brings: brought.get(unit),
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
  units.flatMap((view) => {
    const { unit, latest } = view;
    const run = latest.get(step);
    if (run?.status !== "failed" || releasedAs(run.version) !== versionFor(view, step)) return [];
    const tag = tagOf(context, unit, run.version);
    const since = run.at ? ` ${ago(new Date(run.at), context.clock.now())}` : "";
    context.output.line(`  ${paint("red", "✗")} ${tag} failed on ${step}${since}`);
    return [tag];
  });

/** What the steps before hold, so the person sees what goes on. */
const sayStands = (context: ReleaseContext, units: readonly UnitView[], to: Environment) => {
  const on = new Map<Environment, string[]>();
  for (const unit of units) {
    const step = comesFrom(unit, to);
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
const looksWell = async (context: ReleaseContext, units: readonly UnitView[], to: Environment) => {
  for (const step of new Set(units.flatMap((unit) => comesFrom(unit, to) ?? []))) {
    const there = units.filter((unit) => comesFrom(unit, to) === step);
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
  const what = whatOf(context, units, step);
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

/** The changes main has that no optional step ran, once one ran this release. */
const sayBehind = async (context: ReleaseContext, units: readonly UnitView[]) => {
  const behind = units.filter(isBehind);
  if (behind.length === 0) return;
  const changes = await changesSince(context, behind);
  const named = changes.filter(Boolean);
  const what = changes.length > 0 ? plural(changes.length, "change") : "the last changes";
  context.output.line(
    `  ${paint("yellow", "!")} No step ran ${what} of main${named.length > 0 ? `: ${named.join(", ")}` : ""}`,
  );
};

/** What goes to a step untested: an optional step holds nothing back, so the person is told. */
const sayUntested = async (
  context: ReleaseContext,
  view: PathView,
  { step, units }: Destination,
) => {
  const { skips } = moveTo(units, view.flow, step);
  if (skips.length === 0) return;
  context.output.line(`  ${paint("yellow", "!")} Skips ${listed(skips)}: never tested there`);
  if (step === lastOf(view)) await sayBehind(context, units);
};

/** Units a release would take along though the person picked another step for them. */
const draggedElsewhere = async (
  context: ReleaseContext,
  { step, units }: Destination,
  elsewhere: ReadonlyMap<string, Environment>,
) => {
  const making = units.filter((unit) => !readyFor(unit, step));
  if (elsewhere.size === 0 || making.length === 0) return [];
  const names = new Set(making.map(({ unit }) => unit));
  const { companions } = await prepareRelease(atStep(context, step), names);
  return companions.flatMap(({ app }) => {
    const picked = elsewhere.get(app);
    return picked && picked !== step ? [{ app, step: picked }] : [];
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

/** Whether a step gets test versions: an optional one, which nothing is promoted from. */
const isTest = (view: PathView, step: Environment) => view.flow.optional?.includes(step) ?? false;

/** `--dry-run`: what would go where, then every command it would run. */
const rehearse = async (context: ReleaseContext, view: PathView, { step, units }: Destination) => {
  const versions = isTest(view, step)
    ? (await planTestVersions(context, step, (await leftFor(context, units, step)).ships)).map(
        ({ unit, version }) => ({ name: unit.name, version }),
      )
    : units.map((unit) => ({ name: unit.unit, version: versionFor(unit, step) }));
  const named = new Map(versions.map(({ name, version }) => [name, version]));
  versions.forEach(({ name, version }) =>
    context.output.line(`  ${tagOf(context, name, version)} would ship to ${step}`),
  );
  await askStepQuests(context, units, step);
  const before = [
    ...(!isTest(view, step) && units.some((unit) => !readyFor(unit, step) && !unit.finishing)
      ? ["its release PR merges"]
      : []),
    ...(step === lastOf(view) ? [`you type "${step}"`] : []),
  ];
  if (before.length > 0) context.output.line(paint("dim", `  after ${before.join(", and ")}`));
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
  test: boolean;
}

/** Checks one destination and asks the last word; the run's result when it ends here. */
const agreeTo = async (
  context: ReleaseContext,
  view: PathView,
  {
    destination,
    elsewhere,
    command,
  }: {
    destination: Destination;
    elsewhere: ReadonlyMap<string, Environment>;
    command: Command;
  },
): Promise<Agreed | boolean> => {
  const { step, units: picked } = destination;
  const users = step === lastOf(view);
  const test = isTest(view, step);
  const dragged = test ? [] : await draggedElsewhere(context, destination, elsewhere);
  const [first] = dragged;
  if (first) {
    const names = listed(dragged.map(({ app }) => app));
    fail(
      context,
      `${names} would go too`,
      `it uses what you release, and you picked ${first.step} for it.`,
      [`${START} --to ${first.step}`],
    );
    return false;
  }
  sayStands(context, picked, step);
  await sayUntested(context, view, destination);
  const ready =
    (await looksWell(context, picked, step)) && (await stepQuestsMet(context, picked, step));
  if (!ready) return unattended(context) ? false : nothing(context);
  const going = test ? await leftFor(context, picked, step) : { units: picked, ships: [] };
  if (!(await agree(context, going.units, { step, users, command }))) {
    // Refused with nobody to ask is a failure a script should see.
    return unattended(context) ? false : nothing(context);
  }
  return { ...going, step, test };
};

const promotionOf =
  (step: Environment) =>
  (view: UnitView): Promotion[] => {
    const ready = readyFor(view, step);
    return ready ? [{ view, version: ready.version, step }] : [];
  };

/** Ships what was agreed: a test version, a tag that is there already, or a release made here. */
const shipAgreed = async (
  context: ReleaseContext,
  { step, test, units, ships }: Agreed,
  {
    via,
    held,
    testReleases,
  }: { via?: DeployPath; held?: StartedRun[]; testReleases: ReadTestReleases },
) => {
  const promotions = units.flatMap(promotionOf(step));
  const making = units.filter((unit) => !readyFor(unit, step));
  // A release checks its own needs before its PR opens.
  const checked = new Set(
    (test ? units : promotions.map(({ view }) => view)).map(({ unit }) => unit),
  );
  if (checked.size > 0 && !(await preflight(context, checked))) return false;
  if (test) return shipTest(context, step, { units: ships, via, held });
  if (promotions.length > 0 && !(await shipPromotions(context, step, { promotions, via, held }))) {
    return false;
  }
  if (making.length === 0) return true;
  const startsHere = (name: string) => {
    const unit = context.release.units.find((entry) => entry.name === name);
    return unit !== undefined && releaseStepOf(unitPath(context, unit)) === step;
  };
  return releaseToEntry(atStep(context, step), {
    via,
    scope: new Set(making.map(({ unit }) => unit)),
    held,
    testReleases,
    startsHere,
  });
};

/**
 * Each destination with the versions its units depend on that are not there yet. One picked for
 * another step keeps it. Said before the last word, which names them too.
 */
const withNeeded = async (
  context: ReleaseContext,
  view: PathView,
  destinations: readonly Destination[],
): Promise<Destination[]> => {
  const taken = new Set(destinations.flatMap(({ units }) => units));
  const whole: Destination[] = [];
  for (const { step, units } of destinations) {
    const needed = (await neededBy(context, view, { units, step })).filter(
      ({ unit }) => !taken.has(unit),
    );
    needed.forEach(({ unit, version }) => {
      taken.add(unit);
      context.output.line(
        `  ${paint("yellow", "+")} ${unit.unit} ${version} goes too: what you picked depends on it`,
      );
    });
    whole.push({ step, units: [...needed.map(({ unit }) => unit), ...units] });
  }
  return whole;
};

/**
 * Ships the units to the step picked for each: a test version, or the release itself on a
 * required one. Everything is checked and agreed to before anything ships, and users come last. With several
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
  const ordered = [...(await withNeeded(context, view, destinations))].sort(
    (left, right) => at(left) - at(right),
  );
  if (dryRun) {
    for (const destination of ordered) {
      await sayUntested(context, view, destination);
      await rehearse(context, view, destination);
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
  const tests = agreed.filter(({ test }) => test).map(({ step }) => step);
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
      const what = whatOf(context, destination.units, destination.step);
      context.output.line(`  ${paint("bold", "Now:")} ${what} to ${destination.step}`);
    }
    if (await shipAgreed(shipping, destination, { via, held, testReleases })) continue;
    agreed
      .slice(index + 1)
      .forEach(({ step, units }) =>
        context.output.line(
          paint("yellow", `  Not started: ${whatOf(context, units, step)} to ${step}.`),
        ),
      );
    started = false;
    break;
  }
  const followed = !held || held.length === 0 || (await watchRuns(shipping, held));
  if (!started || !followed) return false;
  await sayReleased(context, await shippedSince(context, view, steps), lastOf(view));
  if (agreed.every(({ step }) => step !== lastOf(view)))
    sayNext(context, agreed.some(({ test }) => !test) ? PROMOTE : START);
  return true;
};

/** `--to`: the step named, unless a required one before it comes first. */
const goTo = async (
  context: ReleaseContext,
  view: PathView,
  { command, ...options }: PathOptions & { to: Environment; command: Command },
): Promise<boolean> => {
  const { to } = options;
  const { units, blockedBy } = moveTo(view.units, view.flow, to);
  if (units.length === 0 && blockedBy) {
    const required = requiredFor(view, to);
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
  const picked = options.dryRun
    ? going
    : await pick(context, view, { units: going, step: to, command });
  if (picked === null) return nothing(context);
  return go(context, view, { ...options, destinations: [{ step: to, units: picked }], command });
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

/** The required steps something waiting goes through before `step`. */
const requiredFor = (view: PathView, step: Environment) =>
  view.flow.path.filter((name) =>
    view.units.some((unit) => unit.next !== null && requiredBefore(unit, step).includes(name)),
  );

/** `staging is required first`. */
const whyRequired = (required: readonly Environment[]) =>
  `${listed(required)} ${required.length === 1 ? "is" : "are"} required first`;

/** How to get to `step` through the required ones, and what to write to be allowed past them. */
const exampleTo = (required: readonly Environment[], step: Environment) => [
  `Example: ${[...required, step].map((name) => `${START} --to ${name}`).join(", then ")}`,
  `To allow skipping, in releasePath: ${required.map((name) => `{ name: "${name}", optional: true }`).join(", ")}`,
];

/** Promote has nothing yet: what main has that no step ran, and the command that goes on. */
const sayNotReady = async (context: ReleaseContext, view: PathView) => {
  const last = lastOf(view);
  await sayBehind(context, view.units);
  const required = requiredFor(view, last);
  const why = `${whyRequired(required)}.`;
  const example = exampleTo(required, last);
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

/** What can go where: what is new on main, and what a step runs already; only that for `promote`. */
const offersOf = async (
  context: ReleaseContext,
  view: PathView,
  command: Command,
): Promise<Offer[]> => {
  const { units, flow } = view;
  const finds = command === "start" ? [startMoves, promoteMoves] : [promoteMoves];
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

/** Asks what goes, and where, in one tree. Null when cancelled or when nothing is picked. */
const askWhatAndWhere = async (
  context: ReleaseContext,
  view: PathView,
  { offers, command }: { offers: readonly Offer[]; command: Command },
): Promise<Destination[] | null> => {
  // Every unit goes to the same step, and nowhere else: the question says where.
  const steps = new Set(offers.flatMap(({ choices: moves }) => moves.map(({ step }) => step)));
  const only = command === "promote" && steps.size === 1 ? [...steps][0] : undefined;
  const brought = await bringing(context, view, command);
  const choices = offers.flatMap(({ units: names, choices: moves }) =>
    chosenOf(view, names).map((unit): UnitChoice => {
      const on = moves[0] && comesFrom(unit, moves[0].step);
      const choice = {
        app: unit.unit,
        brings: brought.get(unit.unit),
        pending: true,
        kind: "to release",
        hint: on
          ? `on ${on}`
          : only && moves[0]?.skips.length
            ? `skips ${listed(moves[0].skips)}`
            : "",
      };
      return only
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
      : `What do you want to promote${only ? ` to ${only}` : ", and where"}?`,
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
    const step = only ?? answer.step;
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
  const find = command === "start" ? startMoves : promoteMoves;
  const { choices, selected } = find(view.units, view.flow);
  const choice = choices.find(({ step }) => step === selected);
  if (!choice) return sayNothingToMove(context, view, command);
  // A rehearsal ships nothing: it shows the suggestion.
  if (!options.dryRun && unattended(context) && choices.length > 1) {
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
    `  ${paint("bold", "→")} Going to ${step}: ${whatOf(context, units, step)}, the only step possible`,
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

/** Ships the versions a person named, each to its step: also one users had before. */
const goNamed = async (
  context: ReleaseContext,
  view: PathView,
  { units: names = [], to, via, dryRun = false }: PathOptions,
): Promise<boolean> => {
  const found = await namedPromotions(context, view, { names, ...(to ? { to } : {}) });
  if (found === null) return false;
  const steps = view.flow.path.filter((step) => found.some((entry) => entry.step === step));
  for (const step of steps) {
    const units = found.filter((entry) => entry.step === step && isNext(entry));
    const needs = { units: units.map((entry) => entry.view), step, names };
    if (!(await namesAllNeeded(context, view, needs))) return false;
  }
  sayGoesBack(context, found);
  for (const step of steps) {
    const promotions = found.filter((entry) => entry.step === step);
    const what = listed(promotions.map(({ view: { unit }, version }) => `${unit} ${version}`));
    if (dryRun) {
      const scope = new Set(promotions.map(({ view: { unit } }) => unit));
      await planShips(atPromotion(context, step, promotions), step, { units: scope });
      continue;
    }
    const views = promotions.map(({ view: unit, version }): UnitView => ({
      ...unit,
      ready: [{ version, from: unit.ready[0]?.from ?? step, to: step }],
    }));
    if (!(await stepQuestsMet(context, views, step))) return !unattended(context);
    if (step === lastOf(view) && unattended(context)) {
      fail(context, `${step} is where users are`, "a person types its name, --yes is not enough.", [
        `${PROMOTE} ${names.join(" ")}`,
      ]);
      return false;
    }
    const agreed =
      step === lastOf(view)
        ? await context.prompter.typed(`Ship ${what} to ${step}? Type "${step}":`, step)
        : await confirm(context, `Ship ${what} to ${step}?`, true);
    if (!agreed) return unattended(context) ? false : nothing(context);
    const shipping = { ...context, options: { ...context.options, agreed: true } };
    if (!(await preflight(context, new Set(promotions.map(({ view: { unit } }) => unit)))))
      return false;
    if (!(await shipPromotions(shipping, step, { promotions, via }))) return false;
  }
  await sayReleased(context, await shippedSince(context, view, steps), lastOf(view));
  return true;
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
  if (command === "promote" && options.units && options.units.length > 0)
    return goNamed(ready, settled, options);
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

/** `shiplane promote`: takes the versions already released to the next required step. */
export const promoteRelease = (context: ReleaseContext, options: PathOptions = {}) =>
  move(context, "promote", options);
