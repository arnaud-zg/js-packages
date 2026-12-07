import { readToolVersion } from "shiplane/plugin";
import { testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const tool = () =>
  (npmPackageRegistry().requirements?.(testUnit("lib", { module: "published-package" })) ?? [])
    .flatMap(({ tools }) => tools ?? [])
    .find((found) => found.name === "pnpm");

describe("Feature: the pnpm version the release checks", () => {
  it("given the adapter, when its tools are listed, then pnpm needs 9.0.0 or later", () => {
    expect(tool()?.minimum).toBe("9.0.0");
  });

  it.each([
    ["10.10.0\n", "10.10.0"],
    ["9.0.0\n", "9.0.0"],
  ])("given pnpm printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
