import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import type { ChoiceGroup } from "../../ports/terminal.port";
import { treePrompt } from "../../adapters/terminal/tree-prompt";

const KEYS = {
  up: "\u001B[A",
  down: "\u001B[B",
  right: "\u001B[C",
  left: "\u001B[D",
  space: " ",
  enter: "\r",
  ctrlC: "\u0003",
};

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\u001B\[[0-9;?]*[A-Za-z]/g, "");

const unit = (value: string, kind = "first release") => ({
  value,
  label: value,
  kind,
  hint: kind,
  disabled: kind === "with nothing to release",
});

const numbered = (count: number) => Array.from({ length: count }, (_, at) => unit(`lib-${at}`));

const GROUPS: ChoiceGroup<string>[] = [
  {
    label: "apps/",
    open: true,
    choices: [unit("shop", "with changesets"), unit("blog", "with nothing to release")],
  },
  { label: "packages/", open: false, choices: numbered(6) },
];

/** A question asked on a terminal of that size, answered key by key. */
const ask = (
  groups = GROUPS,
  { columns = 100, rows = 40 }: { columns?: number; rows?: number } = {},
) => {
  const writes: string[] = [];
  const modes: boolean[] = [];
  const input = Object.assign(new PassThrough(), {
    setRawMode(mode: boolean) {
      modes.push(mode);
      return this;
    },
  });
  const output = Object.assign(new PassThrough(), {
    columns,
    rows,
    write: (text: string) => Boolean(writes.push(text)),
  });
  const answer = treePrompt(
    {
      message: "What do you want to release?",
      groups,
    },
    { input: input as never, output: output as never },
  );
  const last = () =>
    plain(writes.at(-1) === "\u001B[?25h" ? (writes.at(-2) ?? "") : (writes.at(-1) ?? ""));
  return {
    answer,
    input,
    output,
    modes,
    writes,
    /** Every line of the last redraw. */
    screen: () => last().replace("\r", "").trimEnd().split("\n"),
    type: async (...keys: (keyof typeof KEYS | "a" | "x")[]) => {
      for (const key of keys) input.write(key in KEYS ? KEYS[key as keyof typeof KEYS] : key);
      await new Promise((done) => setImmediate(done));
    },
  };
};

const line = (screen: string[], text: string) => screen.find((shown) => shown.includes(text));

describe("Feature: picking from a tree of folders", () => {
  it("given an open and a closed folder, when everything is ticked, then each says how many are selected and why, with the keys", async () => {
    const { screen, type } = ask();
    expect(line(screen(), "of 8")).toBe("│  0 of 8 selected");

    await type("a");

    expect(line(screen(), "apps/")).toContain(
      "▾ ◼ apps/  1/1 selected · 1 with changesets, 1 with nothing to release",
    );
    expect(line(screen(), "packages/")).toContain("▸ ◼ packages/  6/6 selected · 6 first release");
    expect(line(screen(), "of 8")).toContain(
      "7 of 8 selected · 1 with changesets, 6 first release",
    );
    expect(line(screen(), "lib-0")).toBeUndefined();
    expect(line(screen(), "space select")).toContain("→/← open or close a folder");
  });

  it("given everything ticked, when a folder is unticked as a whole, then only the rest is released", async () => {
    const { answer, type, screen } = ask();

    await type("a", "down", "down", "down", "space");
    expect(line(screen(), "packages/")).toContain("◻ packages/  0/6 selected");
    await type("enter");

    expect(await answer).toEqual([{ value: "shop" }]);
    expect(screen()).toEqual(["◇  What do you want to release?", "│  apps/ shop"]);
  });

  it("given a folder opened, when one of its units is unticked, then the folder is partly selected", async () => {
    const { answer, type, screen } = ask();

    await type("a", "up", "right", "down", "space");
    expect(line(screen(), "packages/")).toContain("◧ packages/  5/6 selected");
    await type("enter");

    expect(await answer).toEqual(
      ["shop", "lib-1", "lib-2", "lib-3", "lib-4", "lib-5"].map((value) => ({ value })),
    );
  });

  it("given a partly selected folder, when it is selected, then all of it is", async () => {
    const { answer, type } = ask();

    await type("up", "right", "down", "space", "up", "space", "enter");

    expect(await answer).toEqual(numbered(6).map(({ value }) => ({ value })));
  });

  it("given the cursor on a unit, when its folder is closed, then the cursor is on the folder", async () => {
    const { type, screen } = ask();

    await type("up", "right", "down", "down", "left");

    expect(line(screen(), "❯")).toContain("▸ ◻ packages/");
    expect(line(screen(), "lib-0")).toBeUndefined();
  });

  it("given a greyed unit, when space is pressed on it, then it stays out", async () => {
    const { answer, type } = ask();

    await type("down", "down", "space", "x", "enter");

    expect(await answer).toEqual([]);
  });

  it("given a twice, when pressed, then all that can be is selected, then nothing", async () => {
    const { type, screen } = ask();

    await type("a");
    expect(line(screen(), "of 8")).toContain("7 of 8 selected");
    await type("a");
    expect(line(screen(), "of 8")).toBe("│  0 of 8 selected");
  });

  it("given nothing selected, when confirmed, then the answer is none, and says so", async () => {
    const { answer, type, screen } = ask();

    await type("enter");

    expect(await answer).toEqual([]);
    expect(screen().at(-1)).toBe("│  nothing");
  });

  it("given many units of a folder, when confirmed, then the answer counts them", async () => {
    const { answer, type, screen } = ask();

    await type("a", "enter");

    expect(await answer).toHaveLength(7);
    expect(screen().at(-1)).toBe("│  packages/ 6 first release");
  });

  it("given ctrl-c, when pressed, then it is cancelled and the terminal is given back", async () => {
    const { answer, type, modes, writes, input, output } = ask();

    await type("ctrlC");

    expect(await answer).toBeNull();
    expect(modes).toEqual([true, false]);
    expect(writes.at(-1)).toBe("\u001B[?25h");
    expect(input.listenerCount("keypress") + output.listenerCount("resize")).toBe(0);
    expect(plain(writes.at(-2) ?? "")).toContain("cancelled");
  });

  it.each([
    { columns: 80, rows: 24 },
    { columns: 40, rows: 15 },
  ])(
    "given a terminal of $columns by $rows and 60 units, when moving through them, then no line or redraw is larger than it",
    async ({ columns, rows }) => {
      const { type, screen } = ask([{ label: "packages/", open: true, choices: numbered(60) }], {
        columns,
        rows,
      });

      await type(...Array.from({ length: 30 }, () => "down" as const));

      expect(screen().length).toBeLessThan(rows);
      expect(Math.max(...screen().map(({ length }) => length))).toBeLessThan(columns);
      expect(line(screen(), "❯")).toContain("lib-29");
      expect(screen().filter((shown) => shown.includes("more"))).toHaveLength(2);
    },
  );

  it("given the terminal resized, when it redraws, then it fits the new width", () => {
    const { output, screen } = ask();

    output.columns = 30;
    output.emit("resize");

    expect(Math.max(...screen().map(({ length }) => length))).toBeLessThan(30);
  });
});

describe("Feature: picking where each thing goes, in the tree", () => {
  const steps = (...names: string[]) => names.map((value) => ({ value, label: value }));
  const ALL = steps("beta", "rc", "production");
  const cli = { ...unit("cli", "to release"), hint: "", together: "cli", steps: ALL };
  const TREE: ChoiceGroup<string>[] = [
    {
      label: "apps/",
      open: true,
      choices: [{ ...unit("site", "to release"), hint: "on rc", steps: steps("production") }],
    },
    {
      label: "packages/",
      open: true,
      choices: [
        cli,
        { ...cli, value: "cli-git", label: "cli-git", nested: true },
        { ...unit("sdk", "to release"), hint: "", steps: ALL },
      ],
    },
  ];
  const toCli = ["down", "down", "down"] as const;

  it("given units that release together, when one is ticked, then the others are too, nothing is asked until enter, then their one step, none selected", async () => {
    const { type, screen } = ask(TREE);

    await type(...toCli, "down", "space");
    expect(line(screen(), "Where")).toBeUndefined();
    await type("enter");

    expect(screen().slice(2, -2)).toEqual([
      "│    ▾ ◻ apps/  0/1 selected · 1 to release",
      "│        ◻ site (on rc)",
      "│    ▾ ◧ packages/  2/3 selected · 3 to release",
      "│        ◼ cli",
      "│  ❯         Where do these 2 go?",
      "│            ○ beta",
      "│            ○ rc",
      "│            ○ production",
      "│          ◼ cli-git",
      "│        ◻ sdk",
    ]);
  });

  it("given the step is asked, when enter is pressed with none under the cursor, then none is picked", async () => {
    const { type, screen } = ask(TREE);

    await type(...toCli, "space", "enter", "enter");

    expect(line(screen(), "❯")).toContain("Where do these 2 go?");
    expect(line(screen(), " cli")).toBe("│        ◼ cli");
  });

  it("given the step is asked, when the cursor moves, then its round is half full, and the step picked is full", async () => {
    const { type, screen } = ask(TREE);

    await type(...toCli, "space", "enter", "down");
    expect(line(screen(), "❯")).toContain("◐ beta");
    expect(line(screen(), "○ rc")).toContain("rc");

    await type("enter", "right", "down", "down");
    expect(line(screen(), "❯")).toContain("◐ rc");
    expect(line(screen(), "● ")).toContain("● beta");
  });

  it("given two things ticked, when each gets its step, then both are answered", async () => {
    const { answer, type, screen } = ask(TREE);

    await type(
      "down",
      "space",
      "enter",
      "down",
      "enter",
      "down",
      "down",
      "space",
      "enter",
      "down",
      "down",
      "enter",
    );
    expect(line(screen(), "cli-git")).toContain("◼ cli-git → rc");
    await type("enter");

    expect(await answer).toEqual([
      { value: "site", step: "production" },
      { value: "cli", step: "rc" },
      { value: "cli-git", step: "rc" },
    ]);
    expect(screen().slice(1)).toEqual([
      "│  apps/ site → production",
      "│  packages/ cli, cli-git → rc",
    ]);
  });

  it("given a folder ticked, when a step is picked, then only that one goes there, the tree is back, and enter asks the next its own", async () => {
    const { answer, type, screen } = ask(TREE);

    await type("down", "down", "space", "enter", "down", "enter");
    expect(line(screen(), "cli-git")).toContain("◼ cli-git → beta");
    expect(line(screen(), " sdk")).toBe("│        ◼ sdk");
    expect(line(screen(), "Where")).toBeUndefined();
    expect(line(screen(), "❯")).toContain("◼ cli → beta");
    await type("enter");
    expect(line(screen(), "❯")).toContain("Where?");
    await type("up", "enter", "enter");

    expect(await answer).toEqual([
      { value: "cli", step: "beta" },
      { value: "cli-git", step: "beta" },
      { value: "sdk", step: "production" },
    ]);
  });

  it("given everything ticked, when each step is picked, then enter asks the next in turn, under its own row", async () => {
    const apart = TREE.map((group) => ({
      ...group,
      choices: group.choices.map((choice) =>
        choice.value === "site" ? { ...choice, steps: steps("preview") } : choice,
      ),
    }));
    const { answer, type, screen } = ask(apart);

    await type("a", "enter");
    expect(line(screen(), "preview")).toContain("○ preview");
    await type("down", "enter", "enter", "down", "enter", "enter", "down", "enter", "enter");

    expect(await answer).toEqual([
      { value: "site", step: "preview" },
      { value: "cli", step: "beta" },
      { value: "cli-git", step: "beta" },
      { value: "sdk", step: "beta" },
    ]);
  });

  it("given the step is asked, when the person goes back, then what had no step is not ticked", async () => {
    const { answer, type, screen } = ask(TREE);

    await type(...toCli, "space", "enter", "left");
    expect(line(screen(), "of 4")).toBe("│  0 of 4 selected");
    await type("enter");

    expect(await answer).toEqual([]);
  });

  it("given a step another one is required before, when the step is asked, then it shows why with an example, and can't be picked", async () => {
    const blocked = {
      value: "production",
      label: "production",
      disabled: true,
      hint: "not yet: staging is required first",
      example: ["Example: staging, then production"],
    };
    const choice = {
      ...unit("site", "to release"),
      hint: "",
      steps: [...steps("staging"), blocked],
    };
    const { answer, type, screen } = ask([{ label: "apps/", open: true, choices: [choice] }]);

    await type("down", "space", "enter", "down", "down");

    expect(screen().slice(4, -2)).toEqual([
      "│            Where?",
      "│  ❯         ◐ staging",
      "│            ○ production  not yet: staging is required first",
      "│              Example: staging, then production",
    ]);
    await type("up", "enter", "enter");
    expect(await answer).toEqual([{ value: "site", step: "staging" }]);
  });

  it("given a small terminal and a step asked deep in a list, when moving through the steps, then the cursor stays on screen", async () => {
    const choices = numbered(40).map((choice) => ({ ...choice, steps: ALL }));
    const { type, screen } = ask([{ label: "packages/", open: true, choices }], { rows: 15 });

    await type(
      ...Array.from({ length: 20 }, () => "down" as const),
      "space",
      "enter",
      "down",
      "down",
    );

    expect(line(screen(), "❯")).toContain("◐ rc");
    expect(screen().length).toBeLessThan(15);
  });

  it("given a step chosen already, when the person goes back from another question, then the first one is kept", async () => {
    const { answer, type } = ask(TREE);

    await type(
      "down",
      "space",
      "enter",
      "down",
      "enter",
      "down",
      "down",
      "space",
      "enter",
      "left",
      "enter",
    );

    expect(await answer).toEqual([{ value: "site", step: "production" }]);
  });

  it("given a step one unit of a folder can't go to, when the folder is ticked, then it is blocked for that one only, with why", async () => {
    const why = "not yet: staging is required first";
    const [staging, production] = [steps("staging"), steps("production")].flat();
    if (!staging || !production) throw new Error("no steps");
    const free = { ...unit("docs", "to release"), steps: [staging, production] };
    const held = {
      ...unit("site", "to release"),
      steps: [staging, { ...production, disabled: true, hint: why }],
    };
    const { answer, type, screen } = ask([{ label: "apps/", open: true, choices: [free, held] }]);

    await type("space", "enter");
    expect(line(screen(), "○ production")).not.toContain(why);
    await type("up", "enter", "enter");
    expect(line(screen(), "○ production")).toContain(why);
    await type("down", "enter", "enter");

    expect(await answer).toEqual([
      { value: "docs", step: "production" },
      { value: "site", step: "staging" },
    ]);
  });

  it("given units of one folder sent to different steps, when confirmed, then the summary says where each goes", async () => {
    const { type, screen } = ask(TREE);

    await type(
      ...toCli,
      "space",
      "enter",
      "down",
      "enter",
      "down",
      "down",
      "space",
      "enter",
      "up",
      "enter",
      "enter",
    );

    expect(screen().at(-1)).toBe("│  packages/ cli, cli-git → beta · sdk → production");
  });

  it("given everything ticked, when the person goes back from one, then only that one is left out", async () => {
    const { answer, type } = ask(TREE);

    await type("a", "enter", "left", "enter", "down", "enter", "enter", "down", "enter", "enter");

    expect(await answer).toEqual([
      { value: "cli", step: "beta" },
      { value: "cli-git", step: "beta" },
      { value: "sdk", step: "beta" },
    ]);
  });

  it("given a step chosen, when the person opens its steps again and goes back, then it is kept", async () => {
    const { answer, type } = ask(TREE);

    await type("down", "space", "enter", "down", "enter", "right", "left", "enter");

    expect(await answer).toEqual([{ value: "site", step: "production" }]);
  });

  it("given a folder where every shared step is blocked for someone, when it is ticked, then each is asked on its own", async () => {
    const [staging, production] = [steps("staging"), steps("production")].flat();
    if (!staging || !production) throw new Error("no steps");
    const tested = { ...unit("docs", "to release"), steps: [production] };
    const fresh = {
      ...unit("site", "to release"),
      steps: [staging, { ...production, disabled: true }],
    };
    const { answer, type } = ask([{ label: "apps/", open: true, choices: [tested, fresh] }]);

    await type("space", "enter", "down", "enter", "enter", "down", "enter", "enter");

    expect(await answer).toEqual([
      { value: "docs", step: "production" },
      { value: "site", step: "staging" },
    ]);
  });
});

describe("Feature: picking a unit picks what it brings", () => {
  const WHERE = ["beta", "production"].map((value) => ({ value, label: value }));
  const ADVICE = {
    value: "advice",
    why: "same changeset as mobile",
    without: "mobile ships its code, its changelog waits",
  };
  const UI = { value: "ui", why: "mobile uses it", without: "mobile ships its code" };
  const own = (value: string) => ({ ...unit(value, "to release"), hint: "" });
  /** mobile brings advice and ui; advice brings mobile; ui brings nothing. */
  const tree = (steps?: typeof WHERE): ChoiceGroup<string>[] => [
    {
      label: "apps/",
      open: true,
      choices: [{ ...own("mobile"), steps, brings: [ADVICE, UI] }],
    },
    {
      label: "packages/",
      open: true,
      choices: [
        {
          ...own("advice"),
          steps,
          brings: [{ value: "mobile", why: "same changeset as advice", without: "its part waits" }],
        },
        { ...own("ui"), steps },
        { ...own("blog"), steps },
      ],
    },
  ];

  it("given an app, when it is ticked, then what it brings is too, each with why, and the rest is not", async () => {
    const { answer, type, screen } = ask(tree());

    await type("down", "space");

    expect(line(screen(), " mobile")).toMatch(/◼ mobile$/);
    expect(line(screen(), " advice")).toContain("◼ advice (same changeset as mobile)");
    expect(line(screen(), " ui")).toContain("◼ ui (mobile uses it)");
    expect(line(screen(), " blog")).toContain("◻ blog");
    await type("enter");
    expect(await answer).toEqual([{ value: "mobile" }, { value: "advice" }, { value: "ui" }]);
  });

  it("given what came along, when one is unticked, then only it leaves, with what that costs", async () => {
    const { answer, type, screen } = ask(tree());

    await type("down", "space", "down", "down", "space");

    expect(line(screen(), " advice")).toContain(
      "◻ advice ! mobile ships its code, its changelog waits",
    );
    await type("enter");
    expect(await answer).toEqual([{ value: "mobile" }, { value: "ui" }]);
  });

  it("given an app unticked, then what came only with it leaves too, and what the person ticked stays", async () => {
    const { answer, type } = ask(tree());

    await type("down", "down", "down", "down", "space");
    await type("up", "up", "up", "space", "space", "enter");

    expect(await answer).toEqual([{ value: "ui" }]);
  });

  it("given steps, when the app gets its step, then what came with it goes there too, and is never asked", async () => {
    const { answer, type, screen } = ask(tree(WHERE));

    await type("down", "space", "enter", "down", "enter");
    expect(line(screen(), " ui")).toContain("◼ ui → beta");
    await type("enter");

    expect(await answer).toEqual([
      { value: "mobile", step: "beta" },
      { value: "advice", step: "beta" },
      { value: "ui", step: "beta" },
    ]);
  });

  it("given the app's step changes, then what came with it follows", async () => {
    const { type, screen } = ask(tree(WHERE));

    await type("down", "space", "enter", "down", "enter");
    await type("right", "down", "down", "enter");

    expect(line(screen(), " mobile")).toContain("→ production");
    expect(line(screen(), " ui")).toContain("→ production");
  });

  it("given the step is asked, when the person goes back, then nothing stays ticked", async () => {
    const { type, screen } = ask(tree(WHERE));

    await type("down", "space", "enter", "left");

    expect(line(screen(), " of 4")).toBe("│  0 of 4 selected");
  });

  it("given a package ticked first, when its step is asked, then the app it brought goes with it", async () => {
    const { answer, type } = ask(tree(WHERE));

    await type("down", "down", "down", "space", "enter", "down", "enter", "enter");

    expect(await answer).toEqual([
      { value: "mobile", step: "beta" },
      { value: "advice", step: "beta" },
    ]);
  });
});
