import { readToolVersion } from "shiplane/plugin";
import { testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { easMobileDistribution } from "../eas-mobile-distribution.adapter";

const tool = () =>
  (easMobileDistribution().requirements?.(testUnit("app", { module: "mobile-app" })) ?? [])
    .flatMap(({ tools }) => tools ?? [])
    .find((found) => found.name === "eas");

describe("Feature: the eas version the release checks", () => {
  it("given the adapter, when its tools are listed, then eas needs 18.8.0 or later", () => {
    expect(tool()?.minimum).toBe("18.8.0");
  });

  it.each([
    ["eas-cli/18.8.0 darwin-arm64 node-v22.11.0\n", "18.8.0"],
    ["eas-cli/24.2.0 linux-x64 node-v24.1.0\n", "24.2.0"],
  ])("given eas printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
