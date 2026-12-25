import type { DeployFlow, Environment } from "./environment";
import { releaseStepOf, requiredSteps } from "./environment";

/** A released version that can go on: a required step runs it, and no step after it ever did. */
export interface ReadyVersion {
  version: string;
  from: Environment;
  to: Environment;
}

/** Where one unit stands on its path, as records, tags and its registry say. */
export interface UnitState {
  unit: string;
  /** Its own path. */
  flow: DeployFlow;
  /** The version main makes next; null when it holds nothing new for this unit. */
  next: string | null;
  /** That version left the changesets already: merged and not tagged yet, or tagged and on no step. */
  finishing?: "untagged" | "tagged";
  /** The versions `promote` takes further, whatever main holds since. */
  ready: readonly ReadyVersion[];
  /** The optional steps that run exactly this code. */
  current: readonly Environment[];
  /** The optional steps that ran this release, whatever the code since. */
  reached: readonly Environment[];
  /** When each of them got it last, for those a record tells. */
  reachedAt?: readonly { step: Environment; at: string }[];
  /** The steps its last release went through, the last one included; null when it has none. */
  lastPath: readonly Environment[] | null;
}

/** One step a release can go to. */
export interface Choice {
  step: Environment;
  /** The units that go there. */
  units: string[];
  /** The optional steps it goes past, that never ran this code. */
  skips: Environment[];
  /** What to know before picking it, as a person reads it; empty when there is nothing to say. */
  why: string;
}

/** Every move possible, in the order of the path, and the one selected. */
export interface Moves {
  choices: Choice[];
  selected: Environment | null;
}

const isOptional = ({ optional = [] }: DeployFlow, step: Environment) => optional.includes(step);
const lastOf = ({ path }: DeployFlow) => path[path.length - 1] ?? path[0];

/** Where the furthest of `steps` is on a path; -1 when none is. */
const furthest = ({ path }: DeployFlow, steps: readonly Environment[]) =>
  Math.max(-1, ...steps.map((step) => path.indexOf(step)));

/** The version a unit has ready for `step`; undefined when the step before runs none for it. */
export const readyFor = ({ ready }: UnitState, step: Environment) =>
  ready.find(({ to }) => to === step);

/** The required steps something of this unit goes through before `step`; none when it can go now. */
export const requiredBefore = (state: UnitState, step: Environment): Environment[] => {
  const steps = requiredSteps(state.flow);
  return readyFor(state, step) ? [] : steps.slice(0, Math.max(0, steps.indexOf(step)));
};

/** Whether main has something for `step`: a test version for an optional one, else the release. */
const wants = ({ flow, next, current, finishing }: UnitState, step: Environment) => {
  if (next === null || !flow.path.includes(step)) return false;
  return isOptional(flow, step)
    ? !finishing && !current.includes(step)
    : step === releaseStepOf(flow);
};

/** Whether a unit can go to `step` now: with a version ready for it, or with what main has. */
const goesTo = (state: UnitState, step: Environment) =>
  readyFor(state, step) !== undefined || wants(state, step);

/** The optional steps before `step` that never ran this code: said, they hold nothing back. */
const skippedBy = (state: UnitState, step: Environment) => {
  const { flow, current, reached, finishing } = state;
  return finishing || readyFor(state, step) || furthest(flow, reached) >= flow.path.indexOf(step)
    ? []
    : flow.path
        .slice(furthest(flow, current) + 1, flow.path.indexOf(step))
        .filter((name) => isOptional(flow, name));
};

/** Whether main moved past what an optional step ran of this release. */
export const isBehind = ({ next, current, reached, finishing }: UnitState) =>
  next !== null && !finishing && current.length === 0 && reached.length > 0;

/** The steps skipped by any of `states` on the way to `step`, in order. */
const skipsOf = (states: readonly UnitState[], flow: DeployFlow, step: Environment) => {
  const skipped = new Set(states.flatMap((state) => skippedBy(state, step)));
  return flow.path.filter((name) => skipped.has(name));
};

/**
 * Takes `units` to `step`: those that can go, and the first required step the others go through
 * before.
 */
export const moveTo = (units: readonly UnitState[], flow: DeployFlow, step: Environment) => {
  const going = units.filter((state) => goesTo(state, step));
  const waiting = units.filter(({ next, ready }) => next !== null || ready.length > 0);
  const blocked = waiting.flatMap((state) => requiredBefore(state, step));
  return {
    units: going.map(({ unit }) => unit),
    skips: skipsOf(going, flow, step),
    blockedBy: flow.path.find((name) => blocked.includes(name)) ?? null,
  };
};

/** Every step `goes` takes a unit to, in the order of the path. */
const movesTo = (
  units: readonly UnitState[],
  flow: DeployFlow,
  goes: (state: UnitState, step: Environment) => boolean,
): Omit<Choice, "why">[] =>
  flow.path.flatMap((step) => {
    const going = units.filter((state) => goes(state, step));
    return going.length > 0
      ? [{ step, units: going.map(({ unit }) => unit), skips: skipsOf(going, flow, step) }]
      : [];
  });

/** What a choice costs: the steps it goes past, and whether users get it. */
const costOf = (
  { step, skips }: Pick<Choice, "step" | "skips">,
  { flow, started }: { flow: DeployFlow; started: boolean },
) => {
  const users = step === lastOf(flow);
  const tests = flow.path.filter((name) => name !== step).length;
  const all = !started && users && skips.length === tests && tests > 1;
  const skipping = all
    ? "skips all tests"
    : skips.length > 0
      ? `skips ${skips.join(", ")}`
      : undefined;
  return [skipping, users ? "users get it" : undefined].filter(Boolean).join(", ");
};

/** Every move found, what to know of each, and the one selected: `preferred`, else the first. */
const suggest = (
  found: readonly Omit<Choice, "why">[],
  {
    flow,
    preferred,
    reason,
    started,
  }: {
    flow: DeployFlow;
    /** Whether a step is the one to select, as the last release tells. */
    preferred: (step: Environment) => boolean;
    reason: string;
    started: boolean;
  },
): Moves => {
  // With one step only, there is nothing to suggest.
  const known = found.length > 1 ? found.find(({ step }) => preferred(step)) : undefined;
  const whyOf = (choice: Omit<Choice, "why">) => {
    const cost = costOf(choice, { flow, started });
    return choice === known ? [reason, cost].filter(Boolean).join(", ") : cost;
  };
  return {
    choices: found.map((choice) => ({ ...choice, why: whyOf(choice) })),
    selected: (known ?? found[0])?.step ?? null,
  };
};

/** The steps the last release of these units went through; none when none was ever released. */
const usedBy = (units: readonly UnitState[]) =>
  new Set(units.flatMap(({ lastPath }) => lastPath ?? []));

/** The step this release went to last: by its records, else the furthest it reached. */
const lastReachedBy = (units: readonly UnitState[], flow: DeployFlow) => {
  const [latest] = units
    .flatMap(({ reachedAt }) => reachedAt ?? [])
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  return (
    latest?.step ?? flow.path[Math.max(...units.map(({ reached }) => furthest(flow, reached)))]
  );
};

/** What is left of a release that already used its changesets: it only goes where it is made. */
const finish = (
  units: readonly UnitState[],
  flow: DeployFlow,
  which: UnitState["finishing"],
): Moves => {
  const left = units.filter(({ finishing }) => finishing === which);
  const found = movesTo(left, flow, wants);
  return {
    choices: found.map((choice) => ({ ...choice, why: "its release is not finished" })),
    selected: found[0]?.step ?? null,
  };
};

/**
 * Where what is new on main goes: every optional step, and the first required one. A release under
 * way is suggested the step it went to last; a new one, the step the last release started at.
 */
export const startMoves = (units: readonly UnitState[], flow: DeployFlow): Moves => {
  const merged = finish(units, flow, "untagged");
  if (merged.choices.length > 0) return merged;
  const waiting = units.filter(({ next, finishing }) => next !== null && !finishing);
  const found = movesTo(
    waiting,
    flow,
    // A step before the one that runs this code would only test it again.
    (state, step) =>
      wants(state, step) && state.flow.path.indexOf(step) > furthest(state.flow, state.current),
  );
  if (found.length === 0) return finish(units, flow, "tagged");
  const last = lastReachedBy(
    waiting.filter(({ current }) => current.length === 0),
    flow,
  );
  const used = usedBy(waiting);
  const started = waiting.some(({ current }) => current.length > 0);
  const known = started ? "next step of your last release" : "your last release started here";
  const reason = last === undefined ? known : "continue here";
  return suggest(found, {
    flow,
    preferred: (step) => (last === undefined ? used.has(step) : step === last),
    reason,
    started,
  });
};

/**
 * Where the versions already released go next: the same tag, whatever main holds since. Units with
 * nothing before their users join on the last step, straight from main.
 */
export const promoteMoves = (units: readonly UnitState[], flow: DeployFlow): Moves => {
  const last = lastOf(flow);
  const found = movesTo(
    units,
    flow,
    (state, step) => goesTo(state, step) && (step === last || readyFor(state, step) !== undefined),
  );
  return {
    choices: found.map((choice) => ({
      ...choice,
      why: costOf(choice, { flow, started: false }),
    })),
    selected: found[0]?.step ?? null,
  };
};

/** The command to run next, or null when users have everything. */
export const nextCommand = (
  units: readonly UnitState[],
  flow: DeployFlow,
): "start" | "promote" | null => {
  if (units.some(({ finishing }) => finishing === "untagged")) return "start";
  if (units.some(({ ready }) => ready.length > 0)) return "promote";
  return startMoves(units, flow).choices.length > 0 ? "start" : null;
};
