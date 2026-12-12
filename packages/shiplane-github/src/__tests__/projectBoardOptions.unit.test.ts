import { describe, expect, it } from "vitest";

import { projectBoardOptions } from "../project-board.options";

const VALID = {
  board: "acme/1",
  statuses: {
    review: { label: "Review", color: "pink", means: "On preview, check it" },
    done: { label: "Done", color: "purple", means: "Live, the issue closes" },
  },
  onShip: { preview: { to: "review" }, production: { from: "review", to: "done", close: true } },
};

const problems = (value: unknown) =>
  projectBoardOptions
    .safeParse(value)
    .error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) ?? [];

describe("the options of project-board", () => {
  it("given free status names with a label, a color and a meaning, when read, then they load with block by default", () => {
    expect(projectBoardOptions.parse(VALID).onMismatch).toBe("block");
  });

  it("given a color GitHub does not have or a key a status does not take, when read, then each is refused", () => {
    expect(
      problems({
        ...VALID,
        statuses: { ...VALID.statuses, done: { label: "Done", colour: "purple", means: "x" } },
      }),
    ).toEqual([
      'statuses.done.color: Invalid option: expected one of "gray"|"blue"|"green"|"yellow"|"orange"|"red"|"pink"|"purple"',
      'statuses.done: Unrecognized key: "colour"',
    ]);
  });

  it("given a move to a status the config does not hold, when read, then it names the ones it does", () => {
    expect(problems({ ...VALID, onShip: { production: { to: "doen" } } })).toEqual([
      "onShip.production: doen is not a status. Pick one of: review, done",
    ]);
  });

  it("given two statuses with the same label, when read, then the label is named", () => {
    expect(
      problems({
        ...VALID,
        statuses: { ...VALID.statuses, again: { label: "Review", color: "blue", means: "x" } },
      }),
    ).toEqual(["statuses: Review is used twice"]);
  });
});
