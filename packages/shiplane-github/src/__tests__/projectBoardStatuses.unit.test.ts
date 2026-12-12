import { describe, expect, it } from "vitest";

import type { StatusOption } from "../project-board.port";
import { statusPlan } from "../project-board.statuses";

const BOARD: StatusOption[] = [
  { id: "a", name: "Building", color: "blue", description: "Being built" },
  { id: "b", name: "Accepted", color: "green", description: "Both reviews passed" },
  { id: "c", name: "Abort ?", color: "gray", description: "May be dropped" },
];

describe("planning a board's statuses from the config", () => {
  it("given a board holding every status the config names, when planned, then nothing changes and every option stays", () => {
    const plan = statusPlan(BOARD, [
      { label: "Accepted", color: "green", means: "Both reviews passed" },
    ]);

    expect(plan.changes).toEqual([]);
    expect(plan.options).toEqual(BOARD);
  });

  it("given a label renamed from what it was, a new color and a new status, when planned, then each change is named, ids stay, and the new one comes last", () => {
    const plan = statusPlan(BOARD, [
      { label: "Building", color: "pink", means: "Being built" },
      { label: "Done", color: "purple", means: "Live, the issue closes", was: "Accepted" },
      { label: "Approved", color: "green", means: "Waiting for the promote" },
    ]);

    expect(plan.changes).toEqual([
      "~ Building: blue to pink",
      "~ rename Accepted to Done",
      "~ Done: green to purple",
      "~ Done: means Live, the issue closes",
      "+ create Approved, green: Waiting for the promote",
    ]);
    expect(plan.options).toEqual([
      { id: "a", name: "Building", color: "pink", description: "Being built" },
      { id: "b", name: "Done", color: "purple", description: "Live, the issue closes" },
      { id: "c", name: "Abort ?", color: "gray", description: "May be dropped" },
      { name: "Approved", color: "green", description: "Waiting for the promote" },
    ]);
  });

  it("given statuses the config does not name, when planned, then they stay on the board as they are", () => {
    const plan = statusPlan(BOARD, [{ label: "Released", color: "purple", means: "Live" }]);

    expect(plan.changes).toEqual(["+ create Released, purple: Live"]);
    expect(plan.options.slice(0, 3)).toEqual(BOARD);
  });
});
