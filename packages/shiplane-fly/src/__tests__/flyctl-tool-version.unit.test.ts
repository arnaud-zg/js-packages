import { readToolVersion } from "shiplane/plugin";
import { testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { flyServerHosting } from "../fly-server-hosting.adapter";

const tool = () =>
  (flyServerHosting().requirements?.(testUnit("api", { module: "backend-service" })) ?? [])
    .flatMap(({ tools }) => tools ?? [])
    .find((found) => found.name === "flyctl");

describe("Feature: the flyctl version the release checks", () => {
  it("given the adapter, when its tools are listed, then flyctl needs 0.1.0 or later", () => {
    expect(tool()?.minimum).toBe("0.1.0");
  });

  it.each([
    ["flyctl v0.3.45 darwin/arm64 Commit: 8b7a2d1 BuildDate: 2024-12-02T10:00:00Z\n", "0.3.45"],
    ["flyctl v0.1.0 linux/amd64 Commit: 1a2b3c4 BuildDate: 2023-05-10T00:00:00Z\n", "0.1.0"],
  ])("given flyctl printing %j, when its version is read, then it is %s", (output, version) => {
    expect(tool()).toBeDefined();
    expect(readToolVersion(output)).toBe(version);
  });
});
