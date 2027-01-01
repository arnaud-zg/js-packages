import { RecordingShell, TEST_FLOW, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { easMobileDistribution } from "../eas-mobile-distribution.adapter";

const PAGE = "https://expo.dev/accounts/acme/projects/mobile";

const targetOf = (options: Record<string, unknown>, trying?: string) =>
  easMobileDistribution()
    .create({ root: "/repo", shell: new RecordingShell() })
    .target?.({
      unit: testUnit("mobile"),
      tag: "mobile@1.0.0",
      environment: "preview",
      flow: TEST_FLOW,
      commit: "abc",
      defaultBranch: "main",
      options: { update: "eas:update", ...options },
      ...(trying ? { trying } : {}),
    });

describe("where an EAS app opens", () => {
  it("given its url in the unit file, when it ships, then it opens there", () => {
    expect(targetOf({ url: PAGE })?.url).toBe(PAGE);
  });

  it("given no url, when it ships, then there is nowhere to open it", () => {
    expect(targetOf({})?.url).toBeNull();
  });

  it("given a branch tried, when it ships, then the step's page is not its own", () => {
    expect(targetOf({ url: PAGE }, "login")).toEqual({ name: "EAS branch login", url: null });
  });
});
