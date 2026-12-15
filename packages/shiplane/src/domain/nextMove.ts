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
  /** Why it is offered, as a person reads it. */
  why: string;
}

/** The moves worth showing, the one selected first, and those kept under "Other steps". */
export interface Moves {
  choices: Choice[];
  selected: Environment | null;
  others: Choice[];
}

const NO_MOVE: Moves = { choices: [], selected: null, others: [] };

const isOptional = ({ optional = [] }: DeployFlow, step: Environment) => optional.includes(step);
const lastOf = ({ path }: DeployFlow) => path[path.length - 1] ?? path[0];

/** Where the furthest of `steps` is on a path; -1 when none is. */
const furthest = ({ path }: DeployFlow, steps: readonly Environment[]) =>
  Math.max(-1, ...steps.map((step) => path.indexOf(step)));

/** The first required step that has not run this code and comes before `step`; null when none does. */
export const missingBefore = (
  { flow, current, finishing }: UnitState,
  step: Environment,
): Environment | null => {
  if (finishing) return null;
  const before = flow.path.slice(0, flow.path.indexOf(step));
  return before.find((name) => !isOptional(flow, name) && !current.includes(name)) ?? null;
};

/** The optional steps a unit goes past to reach `step`, from the furthest one that runs this code. */
const skippedBy = ({ flow, current, finishing }: UnitState, step: Environment) =>
  finishing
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
  { flow, shown, started }: { flow: DeployFlow; shown: ReadonlySet<Environment>; started: boolean },
) => {
  const users = step === lastOf(flow);
  // The ones under "Other steps" are not worth naming beside those on screen.
  const visible = skips.filter((name) => shown.has(name));
  const named = visible.length > 0 ? visible : skips;
  const tests = flow.path.filter((name) => name !== step).length;
  const all = !started && users && skips.length === tests && tests > 1;
  const skipping = all
    ? "skips all tests"
    : named.length > 0
      ? `skips ${named.join(", ")}`
      : undefined;
  return [skipping, users ? "users get it" : undefined].filter(Boolean).join(", ");
};

/** Orders what is worth showing by how the last release went, and says why each is there. */
const suggest = (
  found: readonly Omit<Choice, "why">[],
  {
    flow,
    used,
    reason,
    started,
  }: {
    flow: DeployFlow;
    /** The steps of the last release; null when there was none: all are shown. */
    used: ReadonlySet<Environment> | null;
    reason: string;
    started: boolean;
  },
): Moves => {
  const relevant = ({ step }: { step: Environment }) =>
    used === null || used.has(step) || !isOptional(flow, step);
  const visible = found.filter(relevant);
  const shown = new Set(visible.map(({ step }) => step));
  const selected = visible.find(({ step }) => used?.has(step)) ?? visible[0] ?? null;
  const explained = (choice: Omit<Choice, "why">): Choice => {
    const cost = costOf(choice, { flow, shown, started });
    const known = choice === selected && used?.has(choice.step) === true;
    return { ...choice, why: known ? reason : cost || "the next step" };
  };
  return {
    choices: visible.map(explained),
    selected: selected?.step ?? null,
    others: found.filter((choice) => !relevant(choice)).map(explained),
  };
};

/** The steps the last release of these units went through; null when none was ever released. */
const usedBy = (units: readonly UnitState[]) => {
  const paths = units.flatMap(({ lastPath }) => (lastPath ? [lastPath] : []));
  return paths.length === 0 ? null : new Set(paths.flat());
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
    others: [],
  };
};

/**
 * Where what is new on main starts. A release already under way goes back to the furthest step it
 * reached; a new one is suggested the step the last release started at.
 */
export const startMoves = (units: readonly UnitState[], flow: DeployFlow): Moves => {
  const merged = finish(units, flow, ["untagged"]);
  if (merged.choices.length > 0) return merged;
  const waiting = units.filter(isWaiting);
  const found = reachable(waiting, flow, () => true);
  if (found.length === 0) return finish(units, flow, ["tagged"]);
  const reached = Math.max(...waiting.map((state) => furthest(flow, state.reached)));
  if (reached >= 0) {
    const back = found.filter(({ step }) => flow.path.indexOf(step) <= reached).at(-1) ?? found[0];
    // Going past the steps before it was agreed when this release first went there.
    const choice = back && { ...back, skips: [], why: "this release already reached it" };
    return choice ? { choices: [choice], selected: choice.step, others: [] } : NO_MOVE;
  }
  return suggest(found, {
    flow,
    used: usedBy(waiting),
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
  return suggest(found, {
    flow,
    used: usedBy(moving),
    reason: "next step of your last release",
    started: true,
  });
};

/** The command to run next, or null when users have everything. */
export const nextCommand = (
  units: readonly UnitState[],
  flow: DeployFlow,
): "start" | "promote" | null => {
  if (units.some(isBehind)) return "start";
  if (units.some(isMoving)) return "promote";
  return startMoves(units, flow).choices.length > 0 ? "start" : null;
};
