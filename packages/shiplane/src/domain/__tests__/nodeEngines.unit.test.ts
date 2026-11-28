import { describe, expect, it } from "vitest";

import { satisfies } from "../nodeEngines";

describe("Feature: a Node version is checked against an engines range", () => {
  it.each([
    ["v22.23.2", ">=22.23.4", false],
    ["v22.23.4", ">=22.23.4", true],
    ["v24.0.0", ">=22.23.4", true],
    ["v20.19.1", "^20.19.0 || >=22.12.0", true],
    ["v21.0.0", "^20.19.0 || >=22.12.0", false],
    ["v22.12.0", "^20.19.0 || >=22.12.0", true],
    ["v18.20.0", ">=18 <20", true],
    ["v20.0.0", ">=18 <20", false],
    ["v18.2.5", "~18.2", true],
    ["v18.3.0", "~18.2", false],
    ["v22.1.0", "22.x", true],
    ["v23.0.0", "22", false],
    ["v19.0.0", "16 - 18", false],
    ["v18.9.0", "16 - 18", true],
    ["v0.2.5", "^0.2.3", true],
    ["v0.3.0", "^0.2.3", false],
    ["v22.0.0", "*", true],
  ])("given node %s, when the range is %s, then it is met: %s", (version, range, met) => {
    expect(satisfies(version, range)).toBe(met);
  });

  it("given a range it cannot read, when checked, then it says it does not know", () => {
    expect(satisfies("v22.0.0", "latest")).toBeNull();
  });
});
