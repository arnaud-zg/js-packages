import { describe, expect, it } from "vitest";

import type { StatusPlan } from "../../domain/changes";
import { changesetText, testContext, testUnit } from "../../testing/releaseContext";
import { openReleasePr } from "../openReleasePr";
import { prepareRelease } from "../prepareRelease";

describe("a preview release that takes apps along", () => {
  const setUp = () => {
    const world = testContext({
      units: [
        testUnit("expo", { version: "0.2.1" }),
        testUnit("api", { version: "0.0.7" }),
        testUnit("admin", { version: "0.1.4" }),
      ],
    });
    const plan: StatusPlan = {
      changesets: [
        {
          id: "inbox-copy",
          summary: "the mascot's inbox says when a result is new.",
          releases: [
            { name: "@acme/expo", type: "patch" },
            { name: "@acme/assets", type: "patch" },
          ],
        },
      ],
      releases: [
        {
          name: "@acme/expo",
          type: "patch",
          oldVersion: "0.2.1",
          newVersion: "0.2.2",
          changesets: ["inbox-copy"],
        },
        {
          name: "@acme/assets",
          type: "patch",
          oldVersion: "0.1.0",
          newVersion: "0.1.1",
          changesets: ["inbox-copy"],
        },
        {
          name: "@acme/api",
          type: "patch",
          oldVersion: "0.0.7",
          newVersion: "0.0.8",
          changesets: [],
        },
      ],
    };
    world.versioning.seed({
      pending: [
        {
          id: "inbox-copy",
          text: changesetText(
            { "@acme/expo": "patch", "@acme/assets": "patch" },
            "the mascot's inbox says when a result is new.",
          ),
        },
      ],
      plan: () => plan,
      dependencies: { "@acme/expo": ["@acme/assets"], "@acme/api": ["@acme/assets"] },
    });
    return world;
  };

  it("given only expo picked and its changes move a package api uses, when the release is summed up, then api is said to ship too, with the package and whose change moves it", async () => {
    const { context, output, prompter } = setUp();
    prompter.answer(false);

    const prepared = await prepareRelease(context, new Set(["expo"]));
    await openReleasePr(context, prepared);

    expect(prepared.companions.map(({ app }) => app)).toEqual(["api"]);
    expect(output.text).toContain("api is not picked but ships too");
    expect(output.text).toContain("uses @acme/assets, which expo's changes move");
  });
});
