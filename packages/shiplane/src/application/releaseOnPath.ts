import type { DeployPath } from "../domain/deploys";
import type { Environment } from "../domain/environment";
import type { Choice, Moves } from "../domain/nextMove";
import type { ReleaseContext } from "./context";
import type { PathView, UnitView } from "./readUnits";
import { capitalized } from "../domain/environment";
import { isBehind, missingBefore, moveTo, promoteMoves, startMoves } from "../domain/nextMove";
import { releasedAs } from "../domain/testVersion";
import { ago, plural } from "../domain/words";
import { atStep } from "./atStep";
import { mayVersion } from "./openReleasePr";
import { pathTable } from "./pathTable";
import { pickUnits } from "./pickUnits";
import { planShips } from "./planShips";
import { prepareRelease } from "./prepareRelease";
import { previousLooksWell } from "./previousLooksWell";
import { readUnits, sameCode, tagOf } from "./readUnits";
import { releaseToEntry } from "./releaseToEntry";
import { preflight } from "./requirements";
import { confirm, fail, listed, paint } from "./say";
import { shipTest } from "./shipStep";
import { pullDefault } from "./steps";
import {
  afterShipContext,
  checkout,
  decideContext,
  flowOf,
  isRegistry,
  unitTarget,
} from "./targets";
import { planTestVersions } from "./testVersions";
import { tryBranch } from "./tryBranch";
import { unattended } from "./unattended";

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

/** The same for one question of several: a group is told by a name, not only by its size. */
const groupOf = (context: ReleaseContext, units: readonly UnitView[]) => {
  const [first] = units;
  if (units.length <= NAMED || !first) return whatOf(context, units);
  return `${first.unit} and ${plural(units.length - 1, "other")}`;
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
const sayUpToDate = (context: ReleaseContext, view: PathView, command: Command) => {
  const { output, progress } = context;
  const steps = new Set(view.units.flatMap((unit) => (unit.next ? (standsOn(unit) ?? []) : [])));
  const on = view.flow.path.filter((step) => steps.has(step));
  const where = on.length > 0 ? on : [lastOf(view)];
  progress.say(
    "resting",
    `${paint("green", "✓")} ${capitalized(listed(where))} ${where.length === 1 ? "runs" : "run"} everything on main.`,
  );
  if (on.length > 0 && command === "start") sayNext(context, PROMOTE);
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

/**
 * The move to make: the person's pick, asked even when there is only one, which is their consent to
 * what it skips. With nobody to ask it stops: the step is named, never guessed. Null when cancelled.
 */
const choose = async (
  context: ReleaseContext,
  { choices, selected }: Moves,
  {
    view,
    question,
    command,
    dryRun,
  }: { view: PathView; question: string; command: Command; dryRun: boolean },
): Promise<Choice | null> => {
  const suggested = choices.find(({ step }) => step === selected) ?? choices[0] ?? null;
  // A rehearsal ships nothing: it shows the suggestion.
  if (dryRun) return suggested;
  if (unattended(context)) {
    if (choices.length === 1 && suggested?.skips.length === 0) return suggested;
    sayNameStep(context, choices, command);
    return null;
  }
  const all = Math.max(...choices.map(({ units }) => units.length));
  const step = await context.prompter.select(
    question,
    choices.map((choice) => ({
      value: choice.step,
      label: choice.step,
      hint: [
        lastThere(context, chosenOf(view, choice.units), choice.step),
        choice.why,
        choice.units.length < all ? listed(choice.units) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    suggested?.step,
  );
  return choices.find((choice) => choice.step === step) ?? null;
};

/** Units that always release together count as one thing to pick. */
const groupsOf = async ({ services }: ReleaseContext, units: readonly UnitView[]) => {
  const fixed = (await services.versioning.fixedGroups?.()) ?? [];
  const groups = new Map<string, string[]>();
  for (const { unit, source } of units) {
    const at = fixed.findIndex((names) => names.includes(source.packageName));
    const key = at < 0 ? unit : `fixed ${at}`;
    groups.set(key, [...(groups.get(key) ?? []), unit]);
  }
  return [...groups.values()];
};

/**
 * Why a unit with something new is not offered, and the command that moves it. `group` is every
 * unit it releases with, itself included.
 */
const whyHeld = (unit: UnitView, group: readonly UnitView[], command: Command) => {
  const on = standsOn(unit);
  if (command === "start") {
    return on ? `next: ${PROMOTE}` : `starts at ${unit.flow.path[0]}`;
  }
  const before = unit.reached.at(-1);
  if (!before) return `on no step yet, next: ${START}`;
  const missing = group.filter(({ own }) => !own.includes(before)).map(({ unit: name }) => name);
  // The whole group is out of date there: main moved on since.
  if (missing.length === group.length) return `${before} runs older code, next: ${START}`;
  const names = missing.length > NAMED ? plural(missing.length, "unit") : listed(missing);
  return `${before} is missing ${names}, next: ${START}`;
};

/**
 * Which of the units go, asked first, even when there is only one. Those with something new that
 * cannot go are greyed out with why. Not asked when a merged release PR settled it. Null when
 * cancelled.
 */
const pick = async (
  context: ReleaseContext,
  view: PathView,
  {
    units,
    step,
    command,
  }: { units: readonly UnitView[]; step: Environment | undefined; command: Command },
): Promise<UnitView[] | null> => {
  const groups = await groupsOf(context, units);
  // A version tagged already only waits for its own publish: nothing holds it back.
  const held = view.units.filter(
    (unit) => unit.next !== null && !unit.finishing && !units.includes(unit),
  );
  const merged = units.some(({ finishing }) => finishing === "untagged");
  if (merged || unattended(context)) return [...units];
  const offered = units.map((unit) => {
    const others = (groups.find((group) => group.includes(unit.unit))?.length ?? 1) - 1;
    return {
      app: unit.unit,
      pending: true,
      kind: "to release",
      hint: [
        command === "promote" && !standsOn(unit) ? "starts here" : "",
        others > 0 ? `takes ${plural(others, "other")} with it` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });
  const heldGroups = await groupsOf(context, held);
  const greyed = held.map((unit) => {
    const names = heldGroups.find((group) => group.includes(unit.unit)) ?? [unit.unit];
    return {
      app: unit.unit,
      pending: false,
      kind: "held back",
      hint: whyHeld(unit, chosenOf(view, names), command),
    };
  });
  const where = step ? ` to ${step}` : "";
  const picked = await pickUnits(
    context,
    command === "start" ? `What do you want to release${where}?` : `Promote${where}?`,
    [...offered, ...greyed],
  );
  if (picked === null || picked.length === 0) return null;
  const together = groups.filter((group) => group.some((name) => picked.includes(name))).flat();
  return units.filter(({ unit }) => together.includes(unit));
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

/** How to install each package a step just got. */
const sayInstalls = async (
  context: ReleaseContext,
  units: readonly UnitView[],
  { step, users }: { step: Environment; users: boolean },
) => {
  const at = await checkout(context);
  for (const { source } of units.slice(0, NAMED)) {
    const target = unitTarget(context, { unit: source, environment: step, ...at });
    const name = target?.module.publishedName?.(decideContext(context), target.input);
    if (!name) continue;
    context.output.line(`  ${paint("cyan", `npm i ${name}${users ? "" : `@${step}`}`)}`);
  }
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
  if (!(await looksWell(context, picked))) return unattended(context) ? false : nothing(context);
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
  via: DeployPath | undefined,
) => {
  const names = new Set(units.map(({ unit }) => unit));
  if (users) return releaseToEntry(atStep(context, step), { via, scope: names });
  if (!(await preflight(context, names))) return false;
  if (!(await shipTest(context, step, { units: ships, via }))) return false;
  await sayInstalls(context, units, { step, users });
  return true;
};

/**
 * Ships the units to the step picked for each: a test version, or the release itself on the last
 * one. Everything is checked and agreed to before anything ships, and users come last.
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
  for (const [index, destination] of agreed.entries()) {
    if (await shipAgreed(shipping, destination, via)) continue;
    agreed
      .slice(index + 1)
      .forEach(({ step, units }) =>
        context.output.line(
          paint("yellow", `  Not started: ${whatOf(context, units)} to ${step}.`),
        ),
      );
    return false;
  }
  if (agreed.every(({ users }) => !users)) sayNext(context, PROMOTE);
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
    fail(context, `Can't skip ${blockedBy}`, "it is required.", [`${START} --to ${blockedBy}`]);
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

/** A promote with code no step ran: it goes to its step first, when the person agrees. */
const catchUp = async (context: ReleaseContext, view: PathView, moves: Moves) => {
  const behind = view.units.filter(isBehind);
  const choice = moves.choices.find(({ step }) => step === moves.selected);
  const step = choice?.step ?? view.flow.path[0];
  if (behind.length === 0) {
    const units = chosenOf(view, choice?.units ?? []);
    context.output.line(`  ${paint("yellow", "!")} No step runs ${whatOf(context, units)} yet.`);
  } else {
    const changes = await changesSince(context, behind);
    const named = changes.filter(Boolean);
    const what = changes.length > 0 ? plural(changes.length, "change") : "the last changes";
    context.output.line(
      `  ${paint("yellow", "!")} ${step} never ran ${what} of main${named.length > 0 ? `: ${named.join(", ")}` : ""}`,
    );
  }
  return confirm(context, `Ship ${changesWord(behind)} to ${step} first?`, true);
};

const changesWord = (behind: readonly UnitView[]) => (behind.length === 0 ? "it" : "them");

/**
 * Where each picked unit goes, asked one by one; units that always release together get one answer.
 * Those sent to the same step ship together. Null when cancelled.
 */
const askWhere = async (
  context: ReleaseContext,
  view: PathView,
  {
    moves,
    picked,
    find,
    command,
    dryRun,
  }: {
    moves: Moves;
    picked: readonly UnitView[];
    find: typeof startMoves;
    command: Command;
    dryRun: boolean;
  },
): Promise<Destination[] | null> => {
  // Nobody to answer for each, or a merged release that goes on whole: one destination for all.
  const whole =
    dryRun || unattended(context) || picked.some(({ finishing }) => finishing === "untagged");
  const groups = whole ? [] : await groupsOf(context, picked);
  const asked =
    groups.length > 1
      ? groups.map((names) => {
          const units = chosenOf(view, names);
          return { moves: movesOf(moves, units, find, view.flow), name: groupOf };
        })
      : [{ moves, name: whatOf }];
  const byStep = new Map<Environment, string[]>();
  for (const { moves: own, name } of asked) {
    const [largest] = [...own.choices].sort((a, b) => b.units.length - a.units.length);
    const what = name(context, chosenOf(view, largest?.units ?? []));
    const choice = await choose(context, own, {
      view,
      question: command === "start" ? `Where should ${what} go?` : `Promote ${what} to?`,
      command,
      dryRun,
    });
    if (choice === null) return null;
    byStep.set(choice.step, [...(byStep.get(choice.step) ?? []), ...choice.units]);
  }
  return [...byStep].map(([step, names]) => ({ step, units: chosenOf(view, names) }));
};

/** Moves the release one step: from main, or from the step that runs it. */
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
  const { flow, units } = settled;
  const starting = startMoves(units, flow);
  const promoting = promoteMoves(units, flow);
  // A unit still behind holds back no other: what a step runs goes on without it.
  const startsFirst =
    command === "promote" && starting.choices.length > 0 && promoting.choices.length === 0;
  // With one step, or a release to finish, there is nothing to run first.
  const asks = startsFirst && flow.path.length > 1 && !units.some(({ finishing }) => finishing);
  if (asks && !options.dryRun && !(await catchUp(ready, settled, starting))) return nothing(ready);
  const as: Command = startsFirst ? "start" : command;
  const all = as === "start" ? starting : promoting;
  if (all.choices.length === 0) return sayUpToDate(ready, settled, command);
  if (as === "start") sayNewVersion(ready, units);
  const paths = new Set(units.map(({ flow: own }) => own.path.join()));
  if (as === "promote" && paths.size > 1) {
    pathTable(ready, settled).forEach((line) => ready.output.line(line));
    ready.output.line();
  }
  const offered = chosenOf(
    settled,
    all.choices.flatMap((choice) => choice.units),
  );
  const only = all.choices.length === 1 ? all.choices[0]?.step : undefined;
  const picked = options.dryRun
    ? offered
    : await pick(ready, settled, { units: offered, step: only, command: as });
  if (picked === null) return nothing(ready);
  const find = as === "start" ? startMoves : promoteMoves;
  const moves = picked.length === offered.length ? all : movesOf(all, picked, find, flow);
  // Agreeing to ship to the step catching up named is the answer: it is not asked again.
  const agreed =
    asks && !options.dryRun && !unattended(ready)
      ? moves.choices.find(({ step, skips }) => step === starting.selected && skips.length === 0)
      : undefined;
  const destinations = agreed
    ? [{ step: agreed.step, units: chosenOf(settled, agreed.units) }]
    : await askWhere(ready, settled, {
        moves,
        picked,
        find,
        command: as,
        dryRun: options.dryRun === true,
      });
  if (destinations === null) return unattended(ready) ? false : nothing(ready);
  return go(ready, settled, { ...options, destinations, command: as });
};

const isInProgress = ({ units }: PathView) =>
  units.some(({ latest }) => [...latest.values()].some(({ status }) => status === "in-progress"));

/** `shiplane`: ships what is new on main to the step where it starts. */
export const startRelease = (context: ReleaseContext, options: PathOptions = {}) =>
  move(context, "start", options);

/** `shiplane promote`: takes what a step runs to the next one, until users have it. */
export const promoteRelease = (context: ReleaseContext, options: PathOptions = {}) =>
  move(context, "promote", options);
