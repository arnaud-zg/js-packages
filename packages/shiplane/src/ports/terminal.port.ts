import type { Mood } from "../domain/display";

/** Where the CLI writes for a person to read. */
export interface Output {
  line: (text?: string) => void;
}

export interface Choice<Value extends string> {
  value: Value;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/** A step something can go to; one that is `disabled` shows, with why, and can't be picked. */
export interface StepChoice extends Choice<string> {
  /** Shown under the steps: how to get to a disabled one. */
  example?: string[];
}

/** A choice selected along with another one, which can still be unselected on its own. */
export interface Brought {
  value: string;
  /** Beside it while both are selected: `same changeset as site`. */
  why: string;
  /** Beside it once it alone is unselected: what that costs. */
  without: string;
}

/** A choice inside a group. */
export interface GroupedChoice<Value extends string> extends Choice<Value> {
  /** What its group counts it as: `first release`. */
  kind: string;
  /** Choices with the same one are picked together, and go to the same step. */
  together?: string;
  /** What selecting it selects too. Unlike `together`, each can be unselected after. */
  brings?: readonly Brought[];
  /** Drawn under the choice above it, which it goes with. */
  nested?: boolean;
  /** Where it can go, asked as soon as it is picked. Not asked when absent. */
  steps?: StepChoice[];
}

/** A choice picked, and the step picked for it when it had some. */
export interface Picked<Value extends string> {
  value: Value;
  step?: string;
}

/** Choices asked under one heading, such as a folder; it opens, closes and selects as a whole. */
export interface ChoiceGroup<Value extends string> {
  label: string;
  choices: GroupedChoice<Value>[];
  /** Whether its choices show at first. */
  open: boolean;
}

/** Questions to the person. Without a terminal, nothing is asked: each answer is null or false. */
export interface Prompter {
  readonly interactive: boolean;
  /** `initial` is the answer offered first: No unless said. */
  confirm: (question: string, initial?: boolean) => Promise<boolean>;
  /** The typed confirmation asked for where users are: true only when the word is typed exactly. */
  typed: (question: string, word: string) => Promise<boolean>;
  select: <Value extends string>(
    message: string,
    choices: Choice<Value>[],
    initial?: Value,
  ) => Promise<Value | null>;
  multiselect: <Value extends string>(
    message: string,
    choices: Choice<Value>[],
    initial: Value[],
  ) => Promise<Value[] | null>;
  /** As `multiselect`, in a tree, with where each choice goes: no step starts selected. */
  multiselectGroups: <Value extends string>(
    message: string,
    groups: ChoiceGroup<Value>[],
  ) => Promise<Picked<Value>[] | null>;
  text: (message: string, initial?: string) => Promise<string | null>;
  /**
   * As `text`, for a secret such as a one-time code: what is typed shows as `*`. Enter does nothing
   * until something is typed, unless `optional`; null when cancelled (Ctrl-C).
   */
  secret: (message: string, options?: { optional?: boolean }) => Promise<string | null>;
  /** Shows `label` as waiting for up to `ms`; resolves with a key from `keys`, or null on timeout. */
  waitForKey: (label: string, ms: number, keys: readonly string[]) => Promise<string | null>;
  /**
   * Shows `lines()` in place, drawn again each second, until `until` settles or a key from `keys` is
   * pressed, then takes them away. Resolves with the key, or null once `until` settled. Ctrl-C is
   * the key `ctrl-c` when listed. Without a terminal, nothing shows and it waits for `until`.
   */
  follow: (
    lines: () => readonly string[],
    until: Promise<unknown>,
    keys: readonly string[],
  ) => Promise<string | null>;
}

export interface Clock {
  now: () => Date;
  /** Waits, unless something wakes it first. */
  sleep: (ms: number) => Promise<void>;
}

/** A step's place in its run, for the counter and the bar. */
export interface StepPlace {
  index: number;
  total: number;
}

/** A batch running at once: how many of its items are done so far, read on every redraw. */
export interface BatchPlace {
  done: () => number;
  total: number;
}

/**
 * Where the release is, for a person to follow: the stage of its journey, what it is reading or
 * running right now, and the mascot's mood. How much of it shows is the adapter's choice.
 */
export interface Progress {
  /** The release reached `stages[index]`. */
  stage: (stages: readonly string[], index: number) => void;
  /** Runs `work` while showing `label`; a step also shows its place in its run, a batch its count. */
  during: <T>(
    label: string,
    mood: Mood,
    work: () => Promise<T>,
    step?: StepPlace | BatchPlace,
  ) => Promise<T>;
  /** One line, said in a mood: done, failed, nothing to do. */
  say: (mood: Mood, text: string) => void;
}
