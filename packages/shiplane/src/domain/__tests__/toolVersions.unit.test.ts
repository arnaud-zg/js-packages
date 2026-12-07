import { describe, expect, it } from "vitest";

import { forPlatform, joinCommands, judgeTool, readToolVersion } from "../toolVersions";

describe("Feature: reading the version a tool prints", () => {
  it.each([
    ["hostctl version 2.63.0 (2024-11-27)\nhttps://example.com/releases/tag/v2.63.0\n", "2.63.0"],
    ["hostctl v0.3.45 darwin/arm64 Commit: 1a2b3c BuildDate: 2024-12-02T10:00:00Z\n", "0.3.45"],
    ["store-cli/14.2.0 darwin-arm64 node-v22.11.0\n", "14.2.0"],
    [" ⛅️ sitectl 3.99.0\n---------------\n", "3.99.0"],
    ["git version 2.39.5 (Apple Git-154)\n", "2.39.5"],
    ["git version 2.47.1.windows.1\n", "2.47.1"],
    ["9.15.0\n", "9.15.0"],
    ["v22.11.0\n", "22.11.0"],
    ["2.27.11\n", "2.27.11"],
    ["tool 3.0.0-beta.2+build.7\n", "3.0.0-beta.2"],
    ["tool 1.4\n", "1.4"],
  ])("given %j, when it is read, then the version is %s", (output, version) => {
    expect(readToolVersion(output)).toBe(version);
  });

  it.each([[""], ["tool (development build)\n"], ["built 2024-11-27\n"]])(
    "given %j, when it is read, then no version is found",
    (output) => {
      expect(readToolVersion(output)).toBeNull();
    },
  );
});

describe("Feature: judging an installed tool", () => {
  it("given no output, when the tool is judged, then it is missing", () => {
    expect(judgeTool({ output: null, minimum: "2.0.0" })).toEqual({ kind: "missing" });
  });

  it("given an older version than the minimum, when the tool is judged, then it is below", () => {
    expect(judgeTool({ output: "tool 1.9.9", minimum: "2.0.0", latest: "2.4.0" })).toEqual({
      kind: "below",
      installed: "1.9.9",
    });
  });

  it("given a prerelease of the minimum, when the tool is judged, then it is still below", () => {
    expect(judgeTool({ output: "2.0.0-rc.1", minimum: "2.0.0" }).kind).toBe("below");
  });

  it("given a newer release published, when the tool is judged, then it can be upgraded", () => {
    expect(judgeTool({ output: "v2.1.0", minimum: "2.0.0", latest: "v2.10.0" })).toEqual({
      kind: "upgradable",
      installed: "2.1.0",
      latest: "2.10.0",
    });
  });

  it("given the newest release installed, or no release known, when the tool is judged, then it is current", () => {
    expect(judgeTool({ output: "2.10.0", minimum: "2.0.0", latest: "2.10.0" }).kind).toBe(
      "current",
    );
    expect(judgeTool({ output: "2.10.0", minimum: "2.0.0", latest: null }).kind).toBe("current");
  });

  it("given a version it cannot read, when the tool is judged, then it is unread and never blocks", () => {
    expect(judgeTool({ output: "dev build", minimum: "2.0.0" })).toEqual({ kind: "unread" });
  });
});

describe("Feature: one upgrade command per installer", () => {
  const brew = (name: string) => ({ command: "brew", args: ["upgrade", name] });

  it("given two tools upgraded by the same installer, when joined, then one command names both", () => {
    expect(joinCommands([brew("hostctl"), brew("sitectl")])).toEqual([
      { command: "brew", args: ["upgrade", "hostctl", "sitectl"] },
    ]);
  });

  it("given installers that differ or run in another folder, when joined, then each stays its own", () => {
    const own = { command: "hostctl", args: ["version", "upgrade"] };
    const inApp = { command: "pnpm", args: ["add", "-D", "a@latest"], cwd: "apps/app" };
    const inRoot = { command: "pnpm", args: ["add", "-D", "b@latest"] };

    expect(joinCommands([brew("sitectl"), own, inApp, inRoot, brew("git")])).toEqual([
      { command: "brew", args: ["upgrade", "sitectl", "git"] },
      own,
      inApp,
      inRoot,
    ]);
  });

  it("given commands per platform, when picked, then the platform's own wins over the default", () => {
    const commands = { default: brew("hostctl"), win32: { command: "winget", args: ["upgrade"] } };

    expect(forPlatform(commands, "win32")).toEqual(commands.win32);
    expect(forPlatform(commands, "linux")).toEqual(commands.default);
  });
});
