import { RecordingShell, TEST_FLOW, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const KIT = testUnit("kit", {
  dir: "packages/kit",
  packageName: "kit-workspace",
  version: "0.6.0",
  module: "published-package",
});

const input = (options: Record<string, unknown> = {}) => ({
  unit: KIT,
  tag: "kit@0.6.0",
  environment: "preview" as const,
  flow: TEST_FLOW,
  commit: "ae08284",
  defaultBranch: "main",
  options: { access: "public", tag: "latest", ...options },
});

describe("removing a dist-tag", () => {
  const port = npmPackageRegistry().create({ root: "/repo", shell: new RecordingShell() });

  it("given a one-time code, when the job is built, then npm dist-tag rm gets it", () => {
    const job = port.untagJob?.(input({ publishAs: "@acme/kit" }), "feat-x", "123456");

    expect(job?.label).toBe("remove the feat-x tag from @acme/kit");
    expect(job?.local).toMatchObject([
      { command: "npm", args: ["dist-tag", "rm", "@acme/kit", "feat-x", "--otp=123456"] },
    ]);
  });

  it("given npm asks for a one-time code, when the removal fails, then the command to run with it is shown", () => {
    const [command] = port.untagJob?.(input({ publishAs: "@acme/kit" }), "feat-x").local ?? [];

    expect(command?.explains).toMatchObject([
      { says: "EOTP", run: "npm dist-tag rm @acme/kit feat-x --otp=<code>" },
    ]);
  });

  it("given no code, when the job is built, then npm asks for one itself if it needs it", () => {
    expect(port.untagJob?.(input(), "feat-x").local[0]?.args).toEqual([
      "dist-tag",
      "rm",
      "kit-workspace",
      "feat-x",
    ]);
  });
});
