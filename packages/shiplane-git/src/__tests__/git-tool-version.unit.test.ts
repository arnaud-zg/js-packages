import { readToolVersion } from "shiplane/plugin";
import { describe, expect, it } from "vitest";

import { gitSourceControl } from "../git-source-control.adapter";

const tool = () =>
  (gitSourceControl().requirements?.() ?? [])
    .flatMap(({ tools }) => tools ?? [])
    .find((found) => found.name === "git");

describe("Feature: the git version the release checks", () => {
  it("given the adapter, when its tools are listed, then git needs 2.23.0 or later", () => {
    expect(tool()?.minimum).toBe("2.23.0");
  });

  it.each([
    ["git version 2.39.5 (Apple Git-154)\n", "2.39.5"],
    ["git version 2.47.1.windows.1\n", "2.47.1"],
    ["git version 2.23.0\n", "2.23.0"],
  ])("given git printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
