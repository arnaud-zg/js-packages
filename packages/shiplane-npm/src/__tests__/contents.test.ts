import { RecordingShell, TEST_FLOW, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

const KIT = testUnit("kit", {
  dir: "packages/kit",
  packageName: "kit-workspace",
  version: "0.6.0-feat-x.ae08284",
  module: "published-package",
});

const contentsFrom = (reply: { status?: number; stdout?: string }) => {
  const shell = new RecordingShell();
  shell.seed("npm view kit-workspace@0.6.0-feat-x.ae08284 dist --json", reply);
  const port = npmPackageRegistry().create({ root: "/repo", shell });
  return port.contents?.({ shell } as never, {
    unit: KIT,
    tag: "kit@0.6.0-feat-x.ae08284",
    environment: "preview",
    flow: TEST_FLOW,
    commit: "ae08284",
    defaultBranch: "main",
    options: { access: "public", tag: "latest" },
  });
};

describe("what a published version holds, for a test release's summary", () => {
  it("given npm shows the version, when read, then it gives its file count and unpacked size", async () => {
    const stdout = JSON.stringify({ fileCount: 34, unpackedSize: 1_491_343, shasum: "f0da23f" });

    await expect(contentsFrom({ stdout })).resolves.toEqual({ files: 34, bytes: 1_491_343 });
  });

  it("given npm does not show the version yet, when read, then it cannot say", async () => {
    await expect(contentsFrom({ status: 1 })).resolves.toBeNull();
  });
});
