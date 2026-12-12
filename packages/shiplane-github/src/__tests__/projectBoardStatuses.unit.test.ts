import { describe, expect, it } from "vitest";

import type { StatusOption } from "../project-board.port";
import { statusPlan } from "../project-board.statuses";

const BOARD: StatusOption[] = [
  { id: "a", name: "Building", color: "blue", description: "Being built" },
  { id: "b", name: "Accepted", color: "green", description: "Both reviews passed" },
  { id: "c", name: "Abort ?", color: "gray", description: "May be dropped" },
];

describe("planning a board's statuses from the config", () => {
  it("given a board that matches, when planned, then nothing changes and every id is kept", () => {
    const plan = statusPlan(BOARD.slice(0, 2), [
      { label: "Building", color: "blue", means: "Being built" },
      { label: "Accepted", color: "green", means: "Both reviews passed" },
    ]);

    expect(plan.changes).toEqual([]);
    expect(plan.options.map(({ id }) => id)).toEqual(["a", "b"]);
  });

  it("given a label renamed from what it was, a new color, a new status and one dropped, when planned, then each change is named and kept ids stay", () => {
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
      "- delete Abort ?",
    ]);
    expect(plan.options).toEqual([
      { id: "a", name: "Building", color: "pink", description: "Being built" },
      { id: "b", name: "Done", color: "purple", description: "Live, the issue closes" },
      { name: "Approved", color: "green", description: "Waiting for the promote" },
    ]);
  });

  it("given a missing label at the place of an option no status names, when planned, then it is created and that option deleted, never renamed", () => {
    const plan = statusPlan(BOARD.slice(1), [
      { label: "Approved", color: "green", means: "Waiting for the promote" },
      { label: "Accepted", color: "green", means: "Both reviews passed" },
    ]);

    expect(plan.changes).toEqual([
      "+ create Approved, green: Waiting for the promote",
      "- delete Abort ?",
    ]);
  });

  it("given the same statuses in another order, when planned, then it says the order changes", () => {
    const plan = statusPlan(BOARD.slice(0, 2), [
      { label: "Accepted", color: "green", means: "Both reviews passed" },
      { label: "Building", color: "blue", means: "Being built" },
    ]);

    expect(plan.changes).toEqual(["~ put the statuses in the config's order"]);
  });
});
