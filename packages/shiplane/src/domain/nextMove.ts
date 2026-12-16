import type { DeployFlow, Environment } from "./environment";

/** Where one unit stands on its path, as records, tags and its registry say. */
export interface UnitState {
  unit: string;
  /** Its own path. */
  flow: DeployFlow;
  /** The version its users get next; null when main holds nothing new for it. */
  next: string | null;
  /** That version left the changesets already: merged and not tagged yet, or tagged and not live. */
  finishing?: "untagged" | "tagged";
  /** The steps that run exactly this code. */
  current: readonly Environment[];
  /** The steps that ran this release, whatever the code since. */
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

const NO_MOVE: Moves = { choices: [], selected: null };

const isOptional = ({ optional = [] }: DeployFlow, step: Environment) => optional.includes(step);
const lastOf = ({ path }: DeployFlow) => path[path.length - 1] ?? path[0];

/** Where the furthest of `steps` is on a path; -1 when none is. */
const furthest = ({ path }: DeployFlow, steps: readonly Environment[]) =>
  Math.max(-1, ...steps.map((step) => path.indexOf(step)));

/** The required steps that have not run this code and come before `step`, in order. */
export const requiredBefore = (
  { flow, current, finishing }: UnitState,
  step: Environment,
): Environment[] =>
  finishing
    ? []
    : flow.path
        .slice(0, Math.max(0, flow.path.indexOf(step)))
        .filter((name) => !isOptional(flow, name) && !current.includes(name));

/** The first of them; null when there is none. */
export const missingBefore = (state: UnitState, step: Environment): Environment | null =>
  requiredBefore(state, step)[0] ?? null;

/**
 * The optional steps a unit goes past to reach `step`, from the furthest one that runs this code.
 * None up to a step this release reached: going past them was agreed when it first went there.
 */
const skippedBy = ({ flow, current, reached, finishing }: UnitState, step: Environment) =>
  finishing || furthest(flow, reached) >= flow.path.indexOf(step)
    ? []
    : flow.path
        .slice(furthest(flow, current) + 1, flow.path.indexOf(step))
        .filter((name) => isOptional(flow, name));

/** A unit that has something new and is not at `step` yet. */
const wants = ({ flow, next, current, finishing }: UnitState, step: Environment) =>
  next !== null &&
  flow.path.includes(step) &&
  !current.includes(step) &&
  (!finishing || step === lastOf(flow));

/** New on main, and no step runs it as it is now. */
const isWaiting = ({ next, current, finishing }: UnitState) =>
  next !== null && !finishing && current.length === 0;

/** On its way: a step runs it as it is now, its users do not. */
const isMoving = ({ next, current, finishing }: UnitState) =>
  next !== null && !finishing && current.length > 0;

/** Waiting, though a step ran an earlier commit of the same release: main moved past it. */
export const isBehind = (state: UnitState) => isWaiting(state) && state.reached.length > 0;

/**
 * Takes `units` to `step`: those that can go, and the first required step the others must run
 * before. A unit joins a move to the first step of its own path.
 */
export const moveTo = (units: readonly UnitState[], flow: DeployFlow, step: Environment) => {
  const wanting = units.filter((state) => wants(state, step));
  const going = wanting.filter((state) => missingBefore(state, step) === null);
  const blocked = wanting.flatMap((state) => missingBefore(state, step) ?? []);
  const skipped = new Set(going.flatMap((state) => skippedBy(state, step)));
  return {
    units: going.map(({ unit }) => unit),
    skips: flow.path.filter((name) => skipped.has(name)),
    blockedBy: flow.path.find((name) => blocked.includes(name)) ?? null,
  };
};

/**
 * Every step `leading` units can go to, in order: up to the first one a unit may not skip. A step
 * no leading unit goes to is no move of its own.
 */
const reachable = (
  units: readonly UnitState[],
  flow: DeployFlow,
  leads: (state: UnitState, step: Environment) => boolean,
) => {
  const found: Omit<Choice, "why">[] = [];
  for (const step of flow.path) {
    const leading = units.filter((state) => leads(state, step) && wants(state, step));
    const going = leading.filter((state) => missingBefore(state, step) === null);
    if (going.length === 0) continue;
    const joining = units.filter(
      (state) => isWaiting(state) && !leading.includes(state) && state.flow.path[0] === step,
    );
    const skipped = new Set(going.flatMap((state) => skippedBy(state, step)));
    found.push({
      step,
      units: units
        .filter((state) => going.includes(state) || joining.includes(state))
        .map(({ unit }) => unit),
      skips: flow.path.filter((name) => skipped.has(name)),
    });
    if (going.some((state) => !isOptional(state.flow, step))) break;
  }
  return found;
};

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
  const known = found.find(({ step }) => preferred(step));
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

/** What is left of a release that already used its changesets: it only goes to users. */
const finish = (
  units: readonly UnitState[],
  flow: DeployFlow,
  which: readonly UnitState["finishing"][],
): Moves => {
  const left = units.filter(({ finishing }) => finishing && which.includes(finishing));
  if (left.length === 0) return NO_MOVE;
  const step = lastOf(flow);
  const names = left.map(({ unit }) => unit);
  return {
    choices: [{ step, units: names, skips: [], why: "its release is not finished" }],
    selected: step,
  };
};

/**
 * Where what is new on main starts: every step it can go to. A release under way is suggested the
 * step it went to last; a new one, the step the last release started at.
 */
export const startMoves = (units: readonly UnitState[], flow: DeployFlow): Moves => {
  const merged = finish(units, flow, ["untagged"]);
  if (merged.choices.length > 0) return merged;
  const waiting = units.filter(isWaiting);
  const found = reachable(waiting, flow, () => true);
  if (found.length === 0) return finish(units, flow, ["tagged"]);
  const last = lastReachedBy(waiting, flow);
  if (last !== undefined) {
    // A required step before it runs the new code first: it goes as far back as it can.
    const back = found.filter(({ step }) => flow.path.indexOf(step) <= flow.path.indexOf(last));
    const preferred = back.at(-1)?.step;
    return suggest(found, {
      flow,
      preferred: (step) => step === preferred,
      reason: "continue here",
      started: false,
    });
  }
  const used = usedBy(waiting);
  return suggest(found, {
    flow,
    preferred: (step) => used.has(step),
    reason: "your last release started here",
    started: false,
  });
};

/** Where what a step already runs goes next. */
export const promoteMoves = (units: readonly UnitState[], flow: DeployFlow): Moves => {
  const merged = finish(units, flow, ["untagged"]);
  if (merged.choices.length > 0) return merged;
  const moving = units.filter(isMoving);
  const found = reachable(
    units,
    flow,
    (state, step) =>
      isMoving(state) && state.flow.path.indexOf(step) > furthest(state.flow, state.current),
  );
  if (found.length === 0) return finish(units, flow, ["tagged"]);
  const used = usedBy(moving);
  return suggest(found, {
    flow,
    preferred: (step) => used.has(step),
    reason: "next step of your last release",
    started: true,
  });
};

/** Whether what runs on `step` may go to users next: no required step is left between them. */
export const isLastTest = (flow: DeployFlow, step: Environment) =>
  flow.path.slice(flow.path.indexOf(step) + 1, -1).every((name) => isOptional(flow, name));

/** The moves of `promote`: only those that bring what a step runs to users. */
export const toUsers = ({ choices }: Moves, flow: DeployFlow): Moves => {
  const last = choices.filter(({ step }) => step === lastOf(flow));
  return { choices: last, selected: last[0]?.step ?? null };
};

/** The command to run next, or null when users have everything. */
export const nextCommand = (
  units: readonly UnitState[],
  flow: DeployFlow,
): "start" | "promote" | null => {
  if (units.some(isBehind)) return "start";
  if (units.some(isMoving))
    return toUsers(promoteMoves(units, flow), flow).choices.length > 0 ? "promote" : "start";
  return startMoves(units, flow).choices.length > 0 ? "start" : null;
};
