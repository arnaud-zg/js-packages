import { describe, expect, it } from "vitest";

import { planFrom } from "../../testing/plans";
import { testContext, testUnit } from "../../testing/releaseContext";
import { readScope } from "../readScope";
import { missingTags } from "../tagRelease";

const SUMMARY = "A plant not in the catalog yet never blocks its page.";

/** api, released before as `packageName`, with one pending changeset written as `text`. */
const released = (packageName: string, text: string) => {
  const world = testContext({ units: [testUnit("api", { version: "0.0.1", packageName })] });
  const plant = {
    id: "plant-not-in-catalog",
    summary: SUMMARY,
    releases: [{ name: packageName, type: "patch" as const }],
  };
  world.versioning.seed({
    pending: [{ id: plant.id, text }],
    plan: planFrom([plant], { [packageName]: "0.0.1" }),
  });
  world.source.seed({ tags: { "api@0.0.1": "t0" } });
  world.host.seed({
    deployments: [{ title: "Deploy api@0.0.1 to preview", state: "done" }],
    releasedTags: ["api@0.0.1"],
  });
  return world;
};

/** api, never tagged, its version on a commit that is not a release PR's. */
const neverTagged = (pending: { id: string; text: string }[]) => {
  const world = testContext({ units: [testUnit("api", { version: "0.1.0", packageName: "api" })] });
  world.versioning.seed({ pending });
  world.source.seed({
    versionCommits: { "apps/api@0.1.0": { sha: "c1", subject: "feat(api): first page" } },
  });
  return world;
};

describe("Feature: a changeset names its packages however YAML writes them", () => {
  it.each([
    ["unquoted", "api", `---\napi: patch\n---\n\n${SUMMARY}\n`],
    ["single-quoted", "@acme/api", `---\n'@acme/api': patch\n---\n\n${SUMMARY}\n`],
  ])(
    "given a changeset naming api with its key %s, when what changed is read, then api has one pending change",
    async (_how, packageName, text) => {
      const { context } = released(packageName, text);

      expect(await readScope(context, "preview")).toEqual([
        expect.objectContaining({ app: "api", changesets: 1 }),
      ]);
    },
  );

  it("given a never-tagged api named only by an unquoted changeset, when tags are looked for, then api is not tagged as a first release", async () => {
    const { context } = neverTagged([
      { id: "first-page", text: `---\napi: minor\n---\n\nThe first page.\n` },
    ]);

    expect(await missingTags(context)).toEqual([]);
  });

  it("given a never-tagged api no changeset names, when tags are looked for, then its version is tagged as its first release", async () => {
    const { context } = neverTagged([]);

    expect(await missingTags(context)).toEqual([
      expect.objectContaining({ app: "api", version: "0.1.0", tag: "api@0.1.0", sha: "c1" }),
    ]);
  });
});
