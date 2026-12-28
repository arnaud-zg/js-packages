import { describe, expect, it } from "vitest";

import type { UnitState } from "../nextMove";
import type { ReleasePath } from "../releasePath";
import { moveTo, nextCommand, promoteMoves, startMoves } from "../nextMove";
import { flowOfPath } from "../releasePath";

const flowOf = (path: ReleasePath) => {
  const flow = flowOfPath(path);
  if (typeof flow === "string") throw new Error(flow);
  return flow;
};
const optional = (name: string) => ({ name, optional: true });

const THREE = flowOf([optional("testing"), "staging", "production"]);
const MANY = flowOf([
  optional("nightly"),
  optional("alpha"),
  optional("beta"),
  optional("rc"),
  "production",
]);

const state = (overrides: Partial<UnitState> = {}): UnitState => ({
  unit: "api",
  flow: THREE,
  next: "1.3.0",
  ready: [],
  current: [],
  reached: [],
  lastPath: null,
  ...overrides,
});

const shown = ({ choices }: { choices: { step: string; why: string }[] }) =>
  choices.map(({ step, why }) => [step, why]);

describe("Rule: only one move makes sense, so there is no menu", () => {
  it("given one step to users, when a release starts, then it is the only choice", () => {
    const flow = flowOf(["production"]);

    expect(startMoves([state({ flow })], flow)).toMatchObject({
      choices: [{ step: "production", units: ["api"], skips: [] }],
    });
  });

  it("given a required first step, when a release starts, then nothing after it is offered", () => {
    const flow = flowOf(["staging", "production"]);

    expect(shown(startMoves([state({ flow })], flow)).map(([step]) => step)).toEqual(["staging"]);
  });
});

describe("Rule: a required step that has not run this code comes first", () => {
  it("given staging required and not run, when a release starts, then production is not offered", () => {
    expect(startMoves([state()], THREE).choices.map(({ step }) => step)).toEqual([
      "testing",
      "staging",
    ]);
  });

  it("given a fix after staging, with a required testing before it, when it starts, then testing comes first", () => {
    const flow = flowOf(["testing", "staging", "production"]);

    expect(
      startMoves([state({ flow, reached: ["testing", "staging"] })], flow).choices.map(
        ({ step }) => step,
      ),
    ).toEqual(["testing"]);
  });

  it("given --to production, when staging has not run this code, then staging blocks it", () => {
    expect(moveTo([state()], THREE, "production")).toEqual({
      units: [],
      skips: [],
      blockedBy: "staging",
    });
  });
});

describe("Rule: a fix goes back to the step this version reached", () => {
  it("given 0.6.0 reached rc, when a fix starts, then every step is offered and rc is selected", () => {
    const moves = startMoves([state({ flow: MANY, reached: ["nightly", "rc"] })], MANY);

    expect(moves.selected).toBe("rc");
    expect(shown(moves)).toEqual([
      ["nightly", ""],
      ["alpha", ""],
      ["beta", ""],
      ["rc", "continue here"],
      ["production", "skips all tests, users get it"],
    ]);
  });

  it("given nightly got it after rc, when a fix starts, then nightly is selected", () => {
    const reached = ["nightly", "rc"];
    const on = (step: string, at: string) =>
      state({ unit: step, flow: MANY, reached, reachedAt: [{ step, at }] });

    const moves = startMoves(
      [on("rc", "2026-12-14T10:00:00Z"), on("nightly", "2026-12-15T10:00:00Z")],
      MANY,
    );

    expect(moves.selected).toBe("nightly");
  });

  it("given this release reached rc, when beta is named, then going past nightly and alpha is not asked again", () => {
    expect(moveTo([state({ flow: MANY, reached: ["rc"] })], MANY, "beta").skips).toEqual([]);
  });
});

describe("Rule: a new version starts where the last release started", () => {
  it("given the last release went nightly, rc, production, when 0.7.0 starts, then nightly is selected among all of them", () => {
    const lastPath = ["nightly", "rc", "production"];

    const moves = startMoves([state({ flow: MANY, lastPath })], MANY);

    expect(moves.selected).toBe("nightly");
    expect(shown(moves)).toEqual([
      ["nightly", "your last release started here"],
      ["alpha", "skips nightly"],
      ["beta", "skips nightly, alpha"],
      ["rc", "skips nightly, alpha, beta"],
      ["production", "skips all tests, users get it"],
    ]);
  });

  it("given the last release started at staging, when a new one starts, then staging is selected and still says it skips testing", () => {
    const moves = startMoves([state({ lastPath: ["staging", "production"] })], THREE);

    expect(moves.selected).toBe("staging");
    expect(shown(moves)).toEqual([
      ["testing", ""],
      ["staging", "your last release started here, skips testing"],
    ]);
  });

  it("given no release ever, when the first one starts, then the first step is selected and all are shown", () => {
    const moves = startMoves([state({ flow: MANY })], MANY);

    expect(moves.selected).toBe("nightly");
    expect(moves.choices.map(({ step }) => step)).toEqual(MANY.path);
  });
});

describe("Rule: a step that already runs this code is hidden", () => {
  it("given testing runs this code, when it starts again, then only the release is left", () => {
    expect(
      startMoves([state({ current: ["testing"], reached: ["testing"] })], THREE).choices,
    ).toMatchObject([{ step: "staging", skips: [] }]);
  });
});

describe("Rule: promote takes a released version further, whatever main holds", () => {
  const STAGED = flowOf(["staging", "beta", "production"]);
  const tested = { version: "1.2.0", from: "staging", to: "beta" };

  it("given 1.2.0 on staging and 1.3.0 waiting on main, when it is promoted, then beta is the only choice", () => {
    expect(promoteMoves([state({ flow: STAGED, ready: [tested] })], STAGED)).toMatchObject({
      choices: [{ step: "beta", units: ["api"], skips: [] }],
      selected: "beta",
    });
  });

  it("given no step has a version ready, when it is promoted, then there is no move", () => {
    expect(promoteMoves([state()], THREE).choices).toEqual([]);
  });

  it("given an optional step runs this code, when it is promoted, then users get the release from main", () => {
    expect(promoteMoves([state({ flow: MANY, current: ["nightly"] })], MANY).choices).toMatchObject(
      [{ step: "production", skips: ["alpha", "beta", "rc"] }],
    );
  });
});

describe("Rule: a unit is released at the first required step of its own path", () => {
  const flow = flowOf(["testing", "preview", "production"]);
  const mobile = state({ unit: "mobile", flow: flowOf(["preview", "production"]) });
  const sdk = state({ unit: "sdk", flow: flowOf(["production"]) });
  const on = (from: string, to: string) => [{ version: "1.3.0", from, to }];

  it("given all three waiting, when the release starts, then each has its own first step", () => {
    expect(startMoves([state({ flow }), mobile, sdk], flow).choices).toMatchObject([
      { step: "testing", units: ["api"] },
      { step: "preview", units: ["mobile"] },
      { step: "production", units: ["sdk"] },
    ]);
  });

  it("given api and mobile on preview, when they are promoted, then sdk joins on production", () => {
    const units = [
      state({ flow, next: null, ready: on("preview", "production") }),
      { ...mobile, next: null, ready: on("preview", "production") },
      sdk,
    ];

    expect(promoteMoves(units, flow).choices).toMatchObject([
      { step: "production", units: ["api", "mobile", "sdk"] },
    ]);
  });
});

describe("Rule: a release that used its changesets only goes where it is made", () => {
  it("given a merged release not tagged, when anything runs, then it is finished first", () => {
    const merged = state({ unit: "web", finishing: "untagged" });

    expect(startMoves([state(), merged], THREE).choices).toMatchObject([
      { step: "staging", units: ["web"], skips: [] },
    ]);
  });

  it("given a version tagged and not live, when something newer waits, then the newer one starts first", () => {
    const tagged = state({ unit: "web", finishing: "tagged" });

    expect(startMoves([state(), tagged], THREE).choices[0]?.units).toEqual(["api"]);
    expect(startMoves([tagged], THREE).choices[0]?.units).toEqual(["web"]);
  });
});

describe("the command to run next", () => {
  it.each([
    ["something new", state(), "start"],
    [
      "a version ready for users",
      state({ next: null, ready: [{ version: "1.3.0", from: "staging", to: "production" }] }),
      "promote",
    ],
    ["an optional step ran it, a required one is left", state({ current: ["testing"] }), "start"],
    ["main moved past staging", state({ reached: ["staging"] }), "start"],
    ["nothing new", state({ next: null }), null],
  ] as const)("given %s, when status reads it, then it names %s", (_case, unit, command) => {
    expect(nextCommand([unit], THREE)).toBe(command);
  });
});
