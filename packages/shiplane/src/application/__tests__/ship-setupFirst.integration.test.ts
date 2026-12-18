import { describe, expect, it } from "vitest";

import type { Decision } from "../../ports/delivery.port";
import { shipTo } from "../ship";
import { decidingModule, jobOn, shipWorld } from "./shipWorld";

// A package a platform cannot take from here until a person sets it up once, such as a first
// release on a registry that trusts a CI workflow only for a package it already has.

const STEPS = [
  "sign in to the registry",
  "trust the workflow for kit",
  "then run the workflow again",
];

const kitNeedsSetup = () =>
  decidingModule(
    (tag): Decision =>
      tag.startsWith("kit@")
        ? { action: "none", status: "first release", setup: STEPS }
        : { action: "ship", kind: "publish", jobs: [jobOn(`publish ${tag}`)] },
    { kind: "published-package" },
  );

describe("Feature: a package that needs setup before it can ship from here", () => {
  it("given kit needs setup and nothing shipping depends on it, when shipping, then kit is left for later with its steps and app still ships", async () => {
    // given
    const { context, output, shell } = shipWorld([], {
      yes: true,
      deciding: kitNeedsSetup(),
      decided: ["kit", "app"],
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain(
      "  ! kit@0.1.0  first release: left for a later run, the rest ships. On your machine:",
    );
    expect(output.lines).toContain("    1. sign in to the registry");
    expect(output.lines).toContain("    3. then run the workflow again");
    expect(shell.calls.map(({ args }) => args)).toEqual([["publish app@0.1.0"]]);
  });

  it("given kit needs setup and app depends on it, when shipping, then nothing ships and the steps are said", async () => {
    // given
    const { context, output, shell, versioning } = shipWorld([], {
      yes: true,
      deciding: kitNeedsSetup(),
      decided: ["kit", "app"],
    });
    versioning.seed({ dependencies: { "@acme/app": ["@acme/kit"] } });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.text).toContain("kit@0.1.0 needs setup first");
    expect(output.text).toContain("first release, and app depends on it. Nothing was written.");
    expect(output.lines).toContain("    2. trust the workflow for kit");
    expect(shell.calls).toEqual([]);
  });

  it("given kit needs setup alone, when shipping, then nothing ships and the run still succeeds", async () => {
    // given
    const { context, progress, shell } = shipWorld([], {
      yes: true,
      deciding: kitNeedsSetup(),
      decided: ["kit"],
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(progress.events.map(({ text }) => text)).toContain("Nothing to ship live.");
    expect(shell.calls).toEqual([]);
  });

  it("given kit needs setup on a runner, when shipping, then the run page warns with its steps", async () => {
    // given
    const { context, output, shell } = shipWorld([], {
      yes: true,
      deciding: kitNeedsSetup(),
      decided: ["kit"],
    });
    context.options.ci = true;
    shell.seedEnv({ GITHUB_STEP_SUMMARY: "/summary.md" });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(output.lines).toContain(
      "::warning title=kit@0.1.0 left for a later run::first release. On your machine:%0A1. sign in to the registry%0A2. trust the workflow for kit%0A3. then run the workflow again",
    );
  });
});
