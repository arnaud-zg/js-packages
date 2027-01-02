import { describe, expect, it } from "vitest";

import { linkedUnits } from "../linkedUnits";

const links = (given: Partial<Parameters<typeof linkedUnits>[0]>) =>
  linkedUnits({
    names: ["app"],
    together: [],
    uses: new Map(),
    moving: new Set(["app", "kit", "api", "core"]),
    joins: () => true,
    ...given,
  });

describe("Feature: what a release takes along", () => {
  it("given kit shares a changeset with app and another with api, then api stays out", () => {
    const { goes } = links({
      together: [
        ["app", "kit"],
        ["kit", "api"],
      ],
    });

    expect(goes).toEqual([{ unit: "kit", why: "shares", of: ["app"] }]);
  });

  it("given a unit that goes uses core, then core goes too", () => {
    const { goes } = links({
      together: [["app", "kit"]],
      uses: new Map([["kit", new Set(["core"])]]),
    });

    expect(goes).toContainEqual({ unit: "core", why: "used", of: ["kit"] });
  });

  it("given a unit that cannot join, then it waits and brings nothing", () => {
    const { goes, waits } = links({
      together: [["app", "api"]],
      uses: new Map([["api", new Set(["core"])]]),
      joins: (unit) => unit !== "api",
    });

    expect(goes).toEqual([]);
    expect(waits).toEqual([{ unit: "api", why: "shares", of: ["app"] }]);
  });

  it("given a used unit with nothing to release, then it does not go", () => {
    const { goes } = links({ uses: new Map([["app", new Set(["idle"])]]) });

    expect(goes).toEqual([]);
  });
});
