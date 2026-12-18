import { describe, expect, it } from "vitest";

import type { Decision } from "../../ports/delivery.port";
import { shipTo } from "../ship";
import { decidingModule, jobOn, shipWorld } from "./shipWorld";

// A package only a person's machine can ship this time, such as a first release on a registry
// that trusts a CI workflow only for a package it already has.

const kitFromMachine = () =>
  decidingModule(
    (tag): Decision =>
      tag.startsWith("kit@")
        ? { action: "none", status: "first release", fromMachine: true }
        : { action: "ship", kind: "publish", jobs: [jobOn(`publish ${tag}`)] },
    { kind: "published-package" },
  );

const COMMAND = "    shiplane ship kit --channel store/preview --via local";

describe("Feature: a package only a machine can ship this time", () => {
  it("given kit ships from a machine and nothing needs it, when shipping, then kit waits with one command and app still ships", async () => {
    // given
    const { context, output, shell } = shipWorld([], {
      yes: true,
      deciding: kitFromMachine(),
      decided: ["kit", "app"],
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain(
      "  ! kit@0.1.0  first release: left for a later run. On your machine:",
    );
    expect(output.lines).toContain(COMMAND);
    expect(shell.calls.map(({ args }) => args)).toEqual([["publish app@0.1.0"]]);
  });

  it("given app needs kit, and web needs app, when shipping, then all three wait and tool still ships", async () => {
    // given
    const { context, output, shell, versioning } = shipWorld([], {
      yes: true,
      deciding: kitFromMachine(),
      decided: ["kit", "app", "web", "tool"],
    });
    versioning.seed({ dependencies: { "@acme/app": ["@acme/kit"], "@acme/web": ["@acme/app"] } });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain(COMMAND);
    expect(output.lines).toContain("  ! app@0.1.0  needs a unit above first: left for a later run");
    expect(output.lines).toContain("  ! web@0.1.0  needs a unit above first: left for a later run");
    expect(shell.calls.map(({ args }) => args)).toEqual([["publish tool@0.1.0"]]);
  });

  it("given web needs lib, which is not shipping, and lib needs kit, when shipping, then web waits too", async () => {
    // given
    const { context, output, shell, versioning } = shipWorld([], {
      yes: true,
      deciding: kitFromMachine(),
      decided: ["kit", "web"],
    });
    versioning.seed({ dependencies: { "@acme/web": ["@acme/lib"], "@acme/lib": ["@acme/kit"] } });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(output.lines).toContain("  ! web@0.1.0  needs a unit above first: left for a later run");
    expect(shell.calls).toEqual([]);
  });

  it("given kit ships from a machine alone, when shipping, then nothing ships and the run still succeeds", async () => {
    // given
    const { context, progress, shell } = shipWorld([], {
      yes: true,
      deciding: kitFromMachine(),
      decided: ["kit"],
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(progress.events.map(({ text }) => text)).toContain("Nothing to ship live.");
    expect(shell.calls).toEqual([]);
  });

  it("given kit ships from a machine on a runner, when shipping, then the run page warns with the command", async () => {
    // given
    const { context, output, shell } = shipWorld([], {
      yes: true,
      deciding: kitFromMachine(),
      decided: ["kit"],
    });
    context.options.ci = true;
    shell.seedEnv({ GITHUB_STEP_SUMMARY: "/summary.md" });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(output.lines).toContain(
      "::warning title=kit@0.1.0 ships from your machine first::first release. On your machine:%0Ashiplane ship kit --channel store/preview --via local",
    );
  });
});
