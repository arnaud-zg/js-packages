import { describe, expect, it } from "vitest";

import { runLabel } from "../words";

describe("what a run ships, in one short line", () => {
  it("given one unit, when labelled, then it is named in full", () => {
    expect(runLabel(["shiplane@0.6.0-rc.9"], "package")).toBe("shiplane@0.6.0-rc.9");
  });

  it("given several units on the same version, when labelled, then they are counted with that version", () => {
    const names = ["shiplane", "shiplane-git", "shiplane-npm"].map((name) => `${name}@0.6.0-rc.9`);

    expect(runLabel(names, "package")).toBe("3 packages · 0.6.0-rc.9");
  });

  it("given several units on different versions, when labelled, then they are only counted", () => {
    expect(runLabel(["api@1.0.0", "web@2.1.0"], "unit")).toBe("2 units");
  });
});
