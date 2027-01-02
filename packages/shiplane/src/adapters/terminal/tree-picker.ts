import type { styleText } from "node:util";

import type { ChoiceGroup, GroupedChoice, Picked, StepChoice } from "../../ports/terminal.port";

type Style = Parameters<typeof styleText>[0];

/** A piece of one line and how it looks. */
export interface Span {
  text: string;
  style?: Style;
}

export type Line = Span[];

/** The shapes a tree is drawn with; a terminal without Unicode gets its own. */
export interface Glyphs {
  bar: string;
  end: string;
  active: string;
  done: string;
  cancelled: string;
  on: string;
  some: string;
  off: string;
  picked: string;
  /** Under the cursor, not picked yet. */
  pointed: string;
  unpicked: string;
  opened: string;
  closed: string;
  cursor: string;
}

type Group = ChoiceGroup<string>;
type Choice = GroupedChoice<string>;

type Row = { type: "group"; group: Group } | { type: "choice"; group: Group; choice: Choice };

/** The step being asked for what was just picked. */
interface Asking {
  values: readonly string[];
  steps: readonly StepChoice[];
  /** The step the cursor is on; -1 on the question itself, so no step is ever suggested. */
  cursor: number;
}

/** Where a person is in a tree of choices. */
export interface Tree {
  groups: readonly Group[];
  /** Each value selected, with its step once picked. */
  selected: ReadonlyMap<string, string | undefined>;
  /** Those selected by what brings them, not by the person. */
  brought: ReadonlySet<string>;
  asking?: Asking;
  /** The labels of the groups whose choices show. */
  opened: ReadonlySet<string>;
  cursor: number;
}

export const treeOf = (groups: readonly Group[]): Tree => ({
  groups,
  selected: new Map(),
  brought: new Set(),
  opened: new Set(groups.filter(({ open }) => open).map(({ label }) => label)),
  cursor: 0,
});

const rowsOf = ({ groups, opened }: Tree): Row[] =>
  groups.flatMap((group): Row[] => [
    { type: "group", group },
    ...(opened.has(group.label)
      ? group.choices.map((choice): Row => ({ type: "choice", group, choice }))
      : []),
  ]);

const selectable = (choices: readonly Choice[]) =>
  choices.filter(({ disabled }) => !disabled).map(({ value }) => value);

const chosen = (tree: Tree, choices: readonly Choice[]) =>
  choices.filter(({ value }) => tree.selected.has(value));

/** These choices that can be selected, and those that always go with them, wherever they are. */
const linked = ({ groups }: Tree, choices: readonly Choice[]) => {
  const own = choices.filter(({ disabled }) => !disabled);
  const links = new Set(own.flatMap(({ together }) => together ?? []));
  return groups
    .flatMap((group) => group.choices)
    .filter(
      (choice) =>
        own.includes(choice) ||
        (!choice.disabled && choice.together !== undefined && links.has(choice.together)),
    );
};

const choicesIn = ({ groups }: Pick<Tree, "groups">) => groups.flatMap(({ choices }) => choices);

const brings = (choice: Choice, value: string) =>
  choice.brings?.some((other) => other.value === value) ?? false;

/** What these choices select too, that can be and is not already. */
const broughtWith = (tree: Tree, choices: readonly Choice[]) =>
  choicesIn(tree).filter(
    ({ value, disabled }) =>
      !disabled &&
      !tree.selected.has(value) &&
      !choices.some((choice) => choice.value === value) &&
      choices.some((choice) => brings(choice, value)),
  );

/** Why a choice is selected with another, or what leaving it out costs; null when nothing brings it. */
const linkOf = (tree: Tree, { value, disabled }: Choice) => {
  if (disabled) return null;
  const bringing = chosen(tree, choicesIn(tree)).filter(
    (choice) => choice.value !== value && brings(choice, value),
  );
  // What the person picked says more than what came with it.
  const from = bringing.find((choice) => !tree.brought.has(choice.value)) ?? bringing[0];
  return from?.brings?.find((other) => other.value === value) ?? null;
};

/** Asks the one step of units that release together; asks nothing when no step suits them all. */
const ask = (tree: Tree, choices: readonly Choice[]): Tree => {
  const [first, ...others] = choices;
  const steps = (first?.steps ?? []).flatMap((step) => {
    const same = others.map((other) => other.steps?.find(({ value }) => value === step.value));
    if (same.includes(undefined)) return [];
    const blocked = [step, ...same].find((other) => other?.disabled);
    if (blocked) return [blocked];
    // What a step says of one unit is not said of the others.
    return same.every((other) => other?.hint === step.hint) ? [step] : [{ ...step, hint: "" }];
  });
  if (steps.every(({ disabled }) => disabled)) return tree;
  return { ...tree, asking: { values: choices.map(({ value }) => value), steps, cursor: -1 } };
};

const open = (tree: Tree, { label }: Group): Tree => ({
  ...tree,
  opened: new Set([...tree.opened, label]),
});

/**
 * Asks the first choice left without a step, under its own row, one that brings others before them:
 * they take its step. Null when none is.
 */
const askNext = (tree: Tree): Tree | null => {
  const left = chosen(tree, choicesIn(tree)).filter(
    ({ value, steps }) => steps && tree.selected.get(value) === undefined,
  );
  const missing = left.find(({ value }) => !tree.brought.has(value)) ?? left[0];
  if (!missing) return null;
  for (const group of tree.groups) {
    if (!group.choices.includes(missing)) continue;
    const opened = open(tree, group);
    const cursor = rowsOf(opened).findIndex(
      (row) => row.type === "choice" && row.choice === missing,
    );
    return ask({ ...opened, cursor }, linked(opened, [missing]));
  }
  return null;
};

/** The tree without what came only with choices no longer selected; what the person picked stays. */
const dropBrought = (tree: Tree): Tree => {
  const kept = chosen(tree, choicesIn(tree)).filter(({ value }) => !tree.brought.has(value));
  const stays = (value: string) =>
    !tree.brought.has(value) || kept.some((choice) => brings(choice, value));
  return {
    ...tree,
    selected: new Map([...tree.selected].filter(([value]) => stays(value))),
    brought: new Set([...tree.brought].filter(stays)),
  };
};

/** Selects every choice that can be and what they bring, or unselects them when all were. */
const toggle = (tree: Tree, choices: readonly Choice[]): Tree => {
  const all = linked(tree, choices);
  const added = all.filter(({ value }) => !tree.selected.has(value));
  const selected = new Map(tree.selected);
  const brought = new Set(tree.brought);
  all.forEach(({ value }) => brought.delete(value));
  if (added.length === 0) {
    all.forEach(({ value }) => selected.delete(value));
    return dropBrought({ ...tree, selected, brought });
  }
  added.forEach(({ value }) => selected.set(value, undefined));
  linked(tree, broughtWith({ ...tree, selected }, added)).forEach(({ value }) => {
    if (selected.has(value)) return;
    selected.set(value, undefined);
    brought.add(value);
  });
  return { ...tree, selected, brought };
};

/** The step under the cursor picked, then back to the tree: Enter asks the next one. */
const pickStep = (tree: Tree, { values, steps, cursor }: Asking): Tree => {
  const step = steps[cursor];
  if (!step || step.disabled) return tree;
  const selected = new Map(tree.selected);
  values.forEach((value) => selected.set(value, step.value));
  const from = choicesIn(tree).filter(({ value }) => values.includes(value));
  const before = new Set(values.map((value) => tree.selected.get(value)));
  const follows = (at: string | undefined) => at === undefined || before.has(at);
  // What came with them goes to the same step, when it can; else it is asked its own.
  chosen(tree, choicesIn(tree))
    .filter(({ value }) => tree.brought.has(value) && follows(tree.selected.get(value)))
    .filter(({ value }) => from.some((choice) => brings(choice, value)))
    .filter(({ steps }) =>
      steps?.some((other) => other.value === step.value && other.disabled !== true),
    )
    .forEach(({ value }) => selected.set(value, step.value));
  return { ...tree, selected, asking: undefined };
};

/** Back to the tree: what has no step yet is not selected after all. */
const leaveSteps = (tree: Tree, { values }: Asking): Tree =>
  dropBrought({
    ...tree,
    selected: new Map(
      [...tree.selected].filter(([value, step]) => step !== undefined || !values.includes(value)),
    ),
    asking: undefined,
  });

/** The cursor on the next step that can be picked, past those that can't. */
const moveStep = (tree: Tree, asking: Asking, by: 1 | -1): Tree => {
  const free = asking.steps.flatMap(({ disabled }, index) => (disabled ? [] : [index]));
  const at = free.indexOf(asking.cursor);
  const next = at < 0 && by < 0 ? free.length - 1 : (at + by + free.length) % free.length;
  return { ...tree, asking: { ...asking, cursor: free[next] ?? -1 } };
};

const pressStep = (tree: Tree, asking: Asking, key: string): Tree => {
  switch (key) {
    case "up":
    case "k":
      return moveStep(tree, asking, -1);
    case "down":
    case "j":
      return moveStep(tree, asking, 1);
    case "space":
      return pickStep(tree, asking);
    case "left":
    case "h":
    case "escape":
      return leaveSteps(tree, asking);
    default:
      return tree;
  }
};

/** Closed, with the cursor on the folder: the choice it was on no longer shows. */
const close = (tree: Tree, { label }: Group): Tree => {
  const next = { ...tree, opened: new Set([...tree.opened].filter((other) => other !== label)) };
  return { ...next, cursor: rowsOf(next).findIndex(({ group }) => group.label === label) };
};

const move = (tree: Tree, by: number): Tree => {
  const { length } = rowsOf(tree);
  return { ...tree, cursor: (tree.cursor + by + length) % length };
};

/** The tree after one key; a key it does not know changes nothing. */
export const press = (tree: Tree, key: string): Tree => {
  if (tree.asking) return pressStep(tree, tree.asking, key);
  const row = rowsOf(tree)[tree.cursor];
  if (!row) return tree;
  switch (key) {
    case "up":
    case "k":
      return move(tree, -1);
    case "down":
    case "j":
      return move(tree, 1);
    case "right":
    case "l":
      return row.type === "choice" && tree.selected.has(row.choice.value)
        ? ask(tree, linked(tree, [row.choice]))
        : open(tree, row.group);
    case "left":
    case "h":
      return close(tree, row.group);
    // Space and `a` only tick: Enter asks each one its step, so nothing is asked unasked for.
    case "space":
      return toggle(tree, row.type === "group" ? row.group.choices : [row.choice]);
    case "a":
      return toggle(
        tree,
        tree.groups.flatMap(({ choices }) => choices),
      );
    default:
      return tree;
  }
};

/**
 * The tree after Enter: the step under the cursor picked, or the first choice left without one
 * asked. Null once everything selected has its step.
 */
export const enter = (tree: Tree): Tree | null =>
  tree.asking ? pickStep(tree, tree.asking) : askNext(tree);

/** What a tree holds, in the order it lists them. */
export const valuesOf = (tree: Tree): Picked<string>[] =>
  tree.groups.flatMap(({ choices }) =>
    chosen(tree, choices).map(({ value }) => {
      const step = tree.selected.get(value);
      return step === undefined ? { value } : { value, step };
    }),
  );

/** `3 with changesets, 40 first release`, each kind in the order it comes. */
const tally = (choices: readonly Choice[]) =>
  [...new Set(choices.map(({ kind }) => kind))]
    .map((kind) => `${choices.filter((choice) => choice.kind === kind).length} ${kind}`)
    .join(", ");

/** A line kept within a width, so a redraw knows how many rows it took. */
export const clip = (line: Line, width: number): Line => {
  let left = width;
  return line.flatMap((span) => {
    if (left <= 0) return [];
    const text = span.text.length > left ? `${span.text.slice(0, left - 1)}…` : span.text;
    left -= text.length;
    return [{ ...span, text }];
  });
};

/** Text broken between `separator`s to fit a width. */
export const wrap = (text: string, width: number, separator = " "): string[] => {
  const lines: string[] = [];
  for (const part of text.split(separator)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + separator.length + part.length <= width) {
      lines[lines.length - 1] = `${last}${separator}${part}`;
    } else lines.push(part);
  }
  return lines;
};

const groupLine = (tree: Tree, group: Group, glyphs: Glyphs): Line => {
  const { choices, label } = group;
  const free = selectable(choices).length;
  const count = chosen(tree, choices).length;
  const box = count === 0 ? glyphs.off : count === free ? glyphs.on : glyphs.some;
  return [
    { text: `${tree.opened.has(label) ? glyphs.opened : glyphs.closed} `, style: "dim" },
    { text: box, style: count > 0 ? "green" : "dim" },
    { text: ` ${label}`, style: free > 0 ? "bold" : "dim" },
    { text: `  ${count}/${free} selected · ${tally(choices)}`, style: "dim" },
  ];
};

const choiceLine = (tree: Tree, choice: Choice, glyphs: Glyphs): Line => {
  const { value, label, hint, disabled, nested } = choice;
  const link = linkOf(tree, choice);
  const on = tree.selected.has(value);
  const step = tree.selected.get(value);
  return [
    {
      text: `${nested ? "      " : "    "}${on ? glyphs.on : glyphs.off}`,
      style: on ? "green" : "dim",
    },
    { text: ` ${label}`, style: disabled ? ["strikethrough", "dim"] : undefined },
    ...(step ? [{ text: ` → ${step}`, style: "cyan" as const }] : []),
    ...(hint ? [{ text: ` (${hint})`, style: "dim" as const }] : []),
    ...(link && tree.brought.has(value) ? [{ text: ` (${link.why})`, style: "dim" as const }] : []),
    ...(link && !on ? [{ text: ` ! ${link.without}`, style: "yellow" as const }] : []),
  ];
};

const EXAMPLE_INDENT = 10;

/** The steps asked, under what was just picked. */
const stepLines = (
  tree: Tree,
  { values, steps, cursor }: Asking,
  { glyphs, columns }: Pick<View, "glyphs" | "columns">,
): Line[] => [
  [{ text: `        ${values.length === 1 ? "Where?" : `Where do these ${values.length} go?`}` }],
  ...steps.map(({ value, label, hint, disabled }, index): Line => {
    const on = values.every((name) => tree.selected.get(name) === value);
    const mark: Span = on
      ? { text: glyphs.picked, style: "green" }
      : index === cursor
        ? { text: glyphs.pointed, style: "cyan" }
        : { text: glyphs.unpicked, style: "dim" };
    return [
      { text: "        " },
      mark,
      { text: " " },
      { text: label, style: disabled ? ["strikethrough", "dim"] : undefined },
      ...(hint
        ? [{ text: `  ${hint}`, style: disabled ? ("yellow" as const) : ("dim" as const) }]
        : []),
    ];
  }),
  // One example is enough: the furthest step's goes through the others.
  ...(steps.filter(({ example }) => example).at(-1)?.example ?? []).flatMap((text) =>
    wrap(text, columns - EXAMPLE_INDENT - 6).map((part): Line => [
      { text: `${" ".repeat(EXAMPLE_INDENT)}${part}`, style: "dim" },
    ]),
  ),
];

const BETWEEN = " • ";
/** The keys of the tree; with steps, Enter asks each one where before it confirms. */
const hintsOf = (withSteps: boolean) =>
  [
    "↑/↓ move",
    "→/← open or close a folder",
    "space select",
    "a all or none",
    withSteps ? "enter ask where, then confirm" : "enter confirm",
    "esc cancel",
    ...(withSteps ? ["→ on a selected one changes its step"] : []),
  ].join(BETWEEN);
const STEP_HINTS = ["↑/↓ move", "enter choose where", "esc back"].join(BETWEEN);

export interface View {
  message: string;
  columns: number;
  rows: number;
  glyphs: Glyphs;
}

/** The rows around the cursor that fit, as where they start and end. */
const windowOf = (count: number, cursor: number, height: number) => {
  if (count <= height) return { start: 0, end: count };
  const start = Math.min(Math.max(0, cursor - Math.floor(height / 2)), count - height);
  return { start, end: start + height };
};

/** The question as it is asked, every line within the terminal, the keys that answer it last. */
export const drawTree = (tree: Tree, { message, columns, rows, glyphs }: View): Line[] => {
  const width = columns - 1;
  const bar: Span = { text: `${glyphs.bar}  `, style: "cyan" };
  const question = wrap(message, width - 3).map((text, index): Line => [
    index === 0 ? { text: `${glyphs.active}  `, style: "cyan" } : bar,
    { text },
  ]);
  const all = tree.groups.flatMap(({ choices }) => choices);
  const picked = chosen(tree, all);
  const why = picked.length > 0 ? ` · ${tally(picked)}` : "";
  const total: Line = [
    bar,
    { text: `${picked.length} of ${all.length} selected`, style: "bold" },
    { text: why },
  ];
  const { asking } = tree;
  const keys = hintsOf(all.some(({ steps }) => steps));
  const hints = wrap(asking ? STEP_HINTS : keys, width - 3, BETWEEN).map((text): Line => [
    bar,
    { text, style: "dim" },
  ]);
  const list = rowsOf(tree).flatMap((row, index) => [
    row.type === "group"
      ? groupLine(tree, row.group, glyphs)
      : choiceLine(tree, row.choice, glyphs),
    ...(asking && index === tree.cursor ? stepLines(tree, asking, { glyphs, columns }) : []),
  ]);
  // The question is right under the row it is asked for, its steps after it.
  const cursor = asking ? tree.cursor + asking.cursor + 2 : tree.cursor;
  // Two "more" lines, the total, the end mark, and the row the terminal keeps for its cursor.
  const height = Math.max(3, rows - question.length - hints.length - 5);
  const { start, end } = windowOf(list.length, cursor, height);
  const more = (count: number): Line => [
    bar,
    { text: count > 0 ? `  … ${count} more` : "", style: "dim" },
  ];
  const shown = list
    .slice(start, end)
    .map((line, index): Line => [
      bar,
      start + index === cursor
        ? { text: `${glyphs.cursor} `, style: "cyan" }
        : { text: " ".repeat(glyphs.cursor.length + 1) },
      ...line,
    ]);
  const scrolls = list.length > height;
  const lines: Line[] = [
    ...question,
    total,
    ...(scrolls ? [more(start)] : []),
    ...shown,
    ...(scrolls ? [more(list.length - end)] : []),
    ...hints,
    [{ text: glyphs.end, style: "cyan" }],
  ];
  return lines.map((line) => clip(line, width));
};

const NAMED_AT_MOST = 5;

/** What stays on screen once answered: what each folder gave, or that it was cancelled. */
export const drawAnswer = (
  tree: Tree,
  { message, columns, glyphs }: View,
  cancelled: boolean,
): Line[] => {
  const picked = tree.groups.flatMap((group) => {
    const units = chosen(tree, group.choices);
    if (units.length === 0) return [];
    const steps = [...new Set(units.map(({ value }) => tree.selected.get(value)))];
    const answers = steps.map((step) => {
      const there = units.filter(({ value }) => tree.selected.get(value) === step);
      const named = there.map(({ label }) => label).join(", ");
      return `${there.length > NAMED_AT_MOST ? tally(there) : named}${step ? ` → ${step}` : ""}`;
    });
    return [`${group.label} ${answers.join(" · ")}`];
  });
  const answer = cancelled ? ["cancelled"] : picked.length > 0 ? picked : ["nothing"];
  const bar: Span = { text: `${glyphs.bar}  `, style: "dim" };
  const mark: Span = cancelled
    ? { text: `${glyphs.cancelled}  `, style: "red" }
    : { text: `${glyphs.done}  `, style: "green" };
  return [
    ...wrap(message, columns - 4).map((text, index): Line => [index === 0 ? mark : bar, { text }]),
    ...answer.map((text): Line => [bar, { text, style: "dim" }]),
  ].map((line) => clip(line, columns - 1));
};
