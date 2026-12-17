import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { HealthState } from "../health";
import type { FakeWorkspace } from "./fakeWorkspace";
import { runHealth } from "../health";
import { createFakeWorkspace } from "./fakeWorkspace";

let workspace: FakeWorkspace;
beforeEach(() => {
  workspace = createFakeWorkspace();
});
afterEach(() => workspace.cleanup());

const APP: Record<HealthState, () => void> = {
  "all-green": () => undefined,
  "out-of-sync": () => workspace.doctorFindsOnlyVersions(),
  "needs-repair": () => workspace.doctorExitCode(1),
};

describe("the health of an expo app", () => {
  it.each([
    ["all-green", 1, ["  ✓ All green"]],
    [
      "out-of-sync",
      2,
      [
        "  ! Out of sync: only versions differ from what the Expo SDK wants",
        "  → Run expo-pnpm-catalog sync",
      ],
    ],
    [
      "needs-repair",
      2,
      [
        "  ✗ Needs repair: expo-doctor found more than versions, which sync cannot fix",
        "  → Fix what expo-doctor lists above, then run this again",
      ],
    ],
  ] as const)(
    "given an app that is %s, when asked, then it says so and what to do, in %i expo-doctor runs",
    async (state, runs, lines) => {
      APP[state]();
      const before = workspace.readAppPackageJson();

      const health = await runHealth(workspace.paths);

      expect(health).toEqual({ state, passed: state === "all-green" });
      expect(workspace.calls()).toHaveLength(runs);
      expect(workspace.output.slice(-1 - lines.length)).toEqual([...lines, ""]);
      expect(workspace.readAppPackageJson()).toBe(before);
    },
  );

  it.each([
    ["out-of-sync", "out-of-sync", true],
    ["needs-repair", "out-of-sync", false],
    ["needs-repair", "needs-repair", true],
    ["all-green", "out-of-sync", true],
  ] as const)(
    "given an app that is %s, when %s is required, then passing is %s",
    async (state, required, passed) => {
      APP[state]();

      expect(await runHealth(workspace.paths, { require: required })).toEqual({ state, passed });
    },
  );
});
