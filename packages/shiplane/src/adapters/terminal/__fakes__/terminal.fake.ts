import type {
  Choice,
  ChoiceGroup,
  Clock,
  Output,
  Picked,
  Prompter,
} from "../../../ports/terminal.port";

/** Everything the CLI printed, in order, without colours. */
export class MemoryOutput implements Output {
  readonly lines: string[] = [];

  line = (text = "") => {
    // eslint-disable-next-line no-control-regex
    this.lines.push(text.replace(/\u001B\[[0-9;]*m/g, ""));
  };

  get text() {
    return this.lines.join("\n");
  }
}

/** A tree is answered with the values picked, or with the step picked for each. */
type Answer = boolean | string | string[] | Record<string, string> | null;

/** A person who answers from a script, in order; every question asked is kept. */
export class ScriptedPrompter implements Prompter {
  readonly asked: string[] = [];
  /** The answer each choice question offered first, by question. */
  readonly initials: Record<string, unknown> = {};
  /** The choices each select question offered, by question. */
  readonly choices: Record<string, Choice<string>[]> = {};
  /** The groups each grouped question offered, by question. */
  readonly groups: Record<string, ChoiceGroup<string>[]> = {};
  private answers: Answer[] = [];

  constructor(readonly interactive = true) {}

  answer(...answers: Answer[]) {
    this.answers.push(...answers);
    return this;
  }

  private next(question: string): Answer {
    this.asked.push(question);
    if (this.answers.length === 0) throw new Error(`Unexpected question: ${question}`);
    return this.answers.shift() ?? null;
  }

  confirm = (question: string, initial = false) => {
    this.initials[question] = initial;
    return Promise.resolve(this.next(question) === true);
  };

  typed = (question: string, word: string) => Promise.resolve(this.next(question) === word);

  select = <Value extends string>(message: string, choices: Choice<Value>[], initial?: Value) => {
    this.initials[message] = initial;
    this.choices[message] = choices;
    return Promise.resolve(this.next(message) as Value | null);
  };

  multiselect = <Value extends string>(
    message: string,
    choices: Choice<Value>[],
    initial: Value[],
  ) => {
    this.initials[message] = initial;
    this.choices[message] = choices;
    return Promise.resolve(this.next(message) as Value[] | null);
  };

  multiselectGroups = <Value extends string>(message: string, groups: ChoiceGroup<Value>[]) => {
    this.groups[message] = groups;
    const answer = this.next(message) as Value[] | Record<Value, string> | null;
    const picked: Picked<Value>[] | null =
      answer === null || Array.isArray(answer)
        ? (answer?.map((value) => ({ value })) ?? null)
        : (Object.entries(answer) as [Value, string][]).map(([value, step]) => ({ value, step }));
    const offered = groups.flatMap(({ choices }) => choices);
    for (const { value, step } of picked ?? []) {
      const steps = offered.find((choice) => choice.value === value)?.steps;
      if (steps && !steps.some((choice) => choice.value === step && !choice.disabled))
        throw new Error(`${message} ${value} can't go to ${step ?? "no step"}`);
    }
    return Promise.resolve(picked);
  };

  text = (message: string) => Promise.resolve(this.next(message) as string | null);

  secret = (message: string) => Promise.resolve(this.next(message) as string | null);

  /** No key is ever pressed: every wait times out, unless keys were queued with `press`. */
  private keys: (string | null)[] = [];

  /** Keys answered in order, one per wait; null lets that wait end with no key. */
  press(...keys: (string | null)[]) {
    this.keys.push(...keys);
    return this;
  }

  waitForKey = () => Promise.resolve(this.keys.shift() ?? null);

  /** What each live block showed, without colours or links, one list of lines per drawing. */
  readonly frames: string[][] = [];

  /** Draws once, waits for `until`, then answers with the next queued key, as if pressed then. */
  follow = async (lines: () => readonly string[], until: Promise<unknown>) => {
    this.frames.push(lines().map(plain));
    await until.catch(() => undefined);
    return this.keys.shift() ?? null;
  };
}

/** A line as a person reads it: no colour, and a link shown as its text. */
// eslint-disable-next-line no-control-regex
const plain = (line: string) => line.replace(/\u001B\[[0-9;]*m|\u001B\]8;;[^\u0007]*\u0007/g, "");

/** A clock fixed at one moment, whose waits return at once. */
export class FixedClock implements Clock {
  constructor(private readonly at: Date) {}

  now = () => this.at;
  sleep = () => Promise.resolve();
}
