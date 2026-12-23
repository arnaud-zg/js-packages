import type { Board, BoardRow } from "maturity-score/plugin";
import { sampleSubject } from "maturity-score/testing";
import { describe, expect, it } from "vitest";

import { conventionalCommit } from "../conventional-commit";

const row = (id: string, levelledUp: boolean, level = "Hatchling"): BoardRow => ({
  id,
  subject: sampleSubject({ id, names: [id] }),
  standing: {
    level: 1,
    reached: { name: level, icon: "🐣", quests: [] },
    xp: 0,
    of: 0,
    levelledUp,
  },
  results: {},
});
const board = (...rows: BoardRow[]): Board => ({
  playedAt: "2026-12-08T12:00:00Z",
  levels: [],
  rows,
});

describe("a Conventional Commits message for a round", () => {
  it("given nobody levelled up, then it says a round was played", () => {
    expect(conventionalCommit()(board(row("tidy", false)))).toBe(
      "chore(maturity): refresh the maturity scores",
    );
  });

  it("given level-ups that fit, then the header names each", () => {
    expect(conventionalCommit()(board(row("tidy", true), row("messy", false)))).toBe(
      "chore(maturity): tidy reached Hatchling 🐣",
    );
  });

  it("given level-ups past the header limit, then the header counts them and the body lists them", () => {
    const long = "A level with a rather long name";

    expect(conventionalCommit()(board(row("tidy", true, long), row("messy", true, long)))).toBe(
      [
        "chore(maturity): 2 subjects levelled up",
        "",
        `- tidy reached ${long} 🐣`,
        `- messy reached ${long} 🐣`,
      ].join("\n"),
    );
  });

  it("given a type, no scope and a lower limit, then it follows them", () => {
    const round = board(row("tidy", true));

    expect(conventionalCommit({ type: "build", scope: "" })(round)).toBe(
      "build: tidy reached Hatchling 🐣",
    );
    expect(conventionalCommit({ scope: "score", headerMax: 30 })(round)).toBe(
      "chore(score): 1 subject levelled up\n\n- tidy reached Hatchling 🐣",
    );
  });
});
