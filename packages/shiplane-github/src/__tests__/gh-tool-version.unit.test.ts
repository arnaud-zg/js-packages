import { readToolVersion } from "shiplane/plugin";
import { describe, expect, it } from "vitest";

import { GH_REQUIREMENT } from "../gh-cli";

const tool = () =>
  [GH_REQUIREMENT].flatMap(({ tools }) => tools ?? []).find((found) => found.name === "gh");

describe("Feature: the gh version the release checks", () => {
  it("given the adapter, when its tools are listed, then gh needs 2.21.0 or later", () => {
    expect(tool()?.minimum).toBe("2.21.0");
  });

  it.each([
    ["gh version 2.63.0 (2024-11-27)\nhttps://github.com/cli/cli/releases/tag/v2.63.0\n", "2.63.0"],
    ["gh version 2.21.0 (2022-12-13)\n", "2.21.0"],
  ])("given gh printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
