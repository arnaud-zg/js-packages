import { describe, expect, it } from "vitest";

import type { Shipped } from "../../modules/module";
import type { Decision } from "../../ports/delivery.port";
import { shipTo } from "../ship";
import { decidingModule, jobOn, shipWorld } from "./shipWorld";

// What each unit needs before it ships: its deploy records, or its own platform's decision.

const rollout = (overrides: Partial<Extract<Decision, { action: "choose" }>> = {}): Decision => ({
  action: "choose",
  lines: ["a is at 10% of users", "no crash so far"],
  question: "How far does a@0.1.0 go?",
  suggested: "half",
  options: [
    {
      value: "half",
      label: "To 50%",
      hint: "about half",
      jobs: [jobOn("roll a to 50%", "a@0.1.0")],
      then: ["watch its crash rate"],
    },
    { value: "hold", label: "Hold", disabled: true, jobs: [] },
  ],
  held: "held at 10%",
  ...overrides,
});

describe("Feature: skipping apps the deploy records say need nothing", () => {
  it("given api's deploy done on preview, when shipping to preview, then api is already there and nothing ships", async () => {
    // given
    const { context, host, ci, output, progress } = shipWorld(["api"], { yes: true });
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to preview", state: "done" }] });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · api@0.1.0  already there");
    expect(output.lines).toContain("Nothing to ship to preview.");
    expect(progress.events).toContainEqual({
      kind: "say",
      mood: "resting",
      text: "Nothing to ship to preview.",
    });
    expect(ci.received).toEqual([]);
  });

  it("given a record a stopped run left in progress, when shipping, then it is marked failed first and said, so it blocks nothing", async () => {
    // given
    const { context, host, output } = shipWorld(["api"], { yes: true });
    host.leaveInProgress({ ref: "api@0.0.9", destination: "fake/preview" });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(host.received).toContainEqual({
      type: "record-failure",
      ref: "api@0.0.9",
      destination: "fake/preview",
    });
    expect(output.lines).toContain(
      "  ! api@0.0.9 on fake/preview: left in progress by a run that stopped, marked failed",
    );
  });

  it("given api's deploy done on preview, recorded under its provider's name, when shipping to preview, then api is already there", async () => {
    // given
    const { context, host, ci, output } = shipWorld(["api"], { yes: true });
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to fake/preview", state: "done" }] });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · api@0.1.0  already there");
    expect(ci.received).toEqual([]);
  });

  it("given api's deploy running on preview, when shipping to preview, then api is shown deploying already", async () => {
    // given
    const { context, host, output } = shipWorld(["api"], { yes: true });
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to preview", state: "running" }] });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(output.lines).toContain("  · api@0.1.0  deploying already");
  });

  it("given api never on preview, when shipping to production, then it says to ship it to preview first and nothing ships", async () => {
    // given
    const { context, prompter, output } = shipWorld(["api"]);
    prompter.answer("production");

    // when
    const ok = await shipTo(context, "production", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · api@0.1.0  not on preview yet: ship it there first");
    expect(output.lines).toContain("Nothing to ship to production.");
  });

  it("given the deploy records cannot be read, when shipping to preview, then api ships as if never deployed", async () => {
    // given
    const { context, host, ci } = shipWorld(["api"], { yes: true });
    host.deployments = () => Promise.reject(new Error("offline"));

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(ci.received).toHaveLength(1);
  });

  it("given web not tagged yet, when shipping api and web, then only api is checked", async () => {
    // given
    const { context, source, progress } = shipWorld(["api", "web"], { yes: true });
    source.seed({ tags: { "api@0.1.0": "c-api" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(progress.events).toContainEqual({
      kind: "during",
      mood: "thinking",
      text: "Checking what api@0.1.0 needs on preview",
    });
  });

  it("given api and web, when shipping web alone, then only web ships and api is never mentioned", async () => {
    // given
    const { context, ci, output } = shipWorld(["api", "web"], { yes: true });

    // when
    await shipTo(context, "preview", { via: "ci", scope: new Set(["web"]) });

    // then
    expect(ci.received.map(({ inputs }) => inputs.units)).toEqual(["web"]);
    expect(output.text).not.toContain("api@0.1.0");
  });

  it("given nothing tagged, when shipping web alone, then there is nothing to ship to preview", async () => {
    // given
    const { context, source, output } = shipWorld(["api", "web"], { yes: true });
    source.seed({ tags: {} });

    // when
    const ok = await shipTo(context, "preview", { scope: new Set(["web"]) });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("Nothing to ship to preview.");
  });
});

describe("Feature: seeing what is checked while a ship decides", () => {
  it("given an app and a package, when shipping, then one progress line checks both together", async () => {
    // given
    const deciding = decidingModule(() => ({ action: "none", status: "on npm" }), {
      kind: "published-package",
    });
    const { context, progress } = shipWorld(["api"], { yes: true, deciding, decided: ["pkg"] });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(progress.events).toContainEqual({
      kind: "during",
      mood: "thinking",
      text: "Checking what 2 units need",
      batch: 2,
    });
  });

  it("given a package alone, when shipping, then it is checked on its registry and nothing ships live", async () => {
    // given
    const deciding = decidingModule(() => ({ action: "none", status: "on npm" }), {
      kind: "published-package",
    });
    const { context, progress, output } = shipWorld([], { yes: true, deciding, decided: ["pkg"] });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(progress.events.map(({ text }) => text)).toContain(
      "Checking what pkg@0.1.0 needs on store",
    );
    expect(output.lines).toContain("  · pkg@0.1.0  on npm");
    expect(output.lines).toContain("Nothing to ship live.");
  });

  it("given an app that is only released, never deployed, when shipping, then its check names no place", async () => {
    // given
    const deciding = decidingModule(() => ({ action: "none", status: "tagged" }), {
      releaseOnly: true,
    });
    const { context, progress } = shipWorld([], { yes: true, deciding, decided: ["tool"] });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(progress.events.map(({ text }) => text)).toContain("Checking what tool@0.1.0 needs");
  });

  it("given a package to publish, when it ships, then it publishes and shiplane status is not suggested", async () => {
    // given
    const deciding = decidingModule(
      () => ({ action: "ship", kind: "publish", jobs: [jobOn("publish pkg")] }),
      { kind: "published-package" },
    );
    const { context, output, shell } = shipWorld([], { yes: true, deciding, decided: ["pkg"] });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(shell.calls.map(({ args }) => args)).toEqual([["publish pkg"]]);
    expect(output.lines).toContain("✓ Triggered. pkg@0.1.0, shipping live on their own.");
    expect(output.text).not.toContain("shiplane status");
  });

  it("given a package that waits for a person to approve it, when it ships, then it says so instead of shipping on its own", async () => {
    // given
    const deciding = decidingModule(
      () => ({
        action: "ship",
        kind: "publish",
        jobs: [{ ...jobOn("stage pkg"), awaitsApproval: "approve pkg@0.1.0 on the registry" }],
      }),
      { kind: "published-package" },
    );
    const { context, output } = shipWorld([], { yes: true, deciding, decided: ["pkg"] });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain(
      "⏸ Waiting for you. pkg@0.1.0 is not out yet: approve pkg@0.1.0 on the registry.",
    );
    expect(output.text).not.toContain("on their own");
  });
});

describe("Feature: choosing how far a rollout or build goes", () => {
  it("given a rollout to choose, when the person picks 50%, then its status and choices are shown and it ships through CI with no second question", async () => {
    // given
    const deciding = decidingModule(() => rollout({ confirmed: true, notLocal: "no key here" }));
    const { context, prompter, output, ci } = shipWorld([], { deciding, decided: ["a"] });
    prompter.answer("half");

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  a is at 10% of users");
    expect(output.lines).toContain("  no crash so far");
    expect(output.lines).toContain("  watch its crash rate");
    expect(prompter.initials["How far does a@0.1.0 go?"]).toBe("half");
    expect(prompter.choices["How far does a@0.1.0 go?"]).toEqual([
      { value: "half", label: "To 50%", hint: "about half", disabled: undefined },
      { value: "hold", label: "Hold", hint: undefined, disabled: true },
    ]);
    expect(output.lines).toContain("  · a@0.1.0  no key here: ships through Fake CI");
    expect(prompter.asked).toEqual(["How far does a@0.1.0 go?"]);
    expect(ci.received.map(({ ref }) => ref)).toEqual(["a@0.1.0"]);
  });

  it("given a rollout to choose, when the person holds, then it says held and nothing ships", async () => {
    // given
    const deciding = decidingModule(() => rollout());
    const { context, prompter, output, ci } = shipWorld([], { deciding, decided: ["a"] });
    prompter.answer("hold");

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · a@0.1.0  held at 10%");
    expect(output.text).not.toContain("watch its crash rate");
    expect(ci.received).toEqual([]);
  });

  it("given a rollout the platform leaves unconfirmed, when the person picks 50%, then they are asked how it ships and to confirm it", async () => {
    // given
    const deciding = decidingModule(() => rollout());
    const { context, prompter } = shipWorld([], { deciding, decided: ["a"] });
    prompter.answer("half", "ci", true);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(prompter.asked).toEqual([
      "How far does a@0.1.0 go?",
      "How should a@0.1.0 ship to preview?",
      "Ship a@0.1.0 to preview through Fake CI?",
    ]);
  });

  it("given a rollout that needs a person and no terminal, when shipping, then it fails with the command to run", async () => {
    // given
    const deciding = decidingModule(() =>
      rollout({
        unattended: {
          title: "Rollout needs a person",
          detail: "run it in a terminal.",
          commands: ["shiplane ship"],
        },
      }),
    );
    const { context, prompter, output } = shipWorld([], {
      interactive: false,
      deciding,
      decided: ["a"],
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain("✗ Rollout needs a person: run it in a terminal.");
    expect(output.lines).toContain("    shiplane ship");
    expect(prompter.asked).toEqual([]);
  });

  it("given a rollout that needs a person, when shipping on a CI runner, then it fails without asking", async () => {
    // given
    const deciding = decidingModule(() =>
      rollout({
        unattended: { title: "Rollout needs a person", detail: "not on CI.", commands: [] },
      }),
    );
    const { context, prompter } = shipWorld([], { deciding, decided: ["a"] });
    context.options.ci = true;

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(prompter.asked).toEqual([]);
  });

  it("given a rollout that may wait and no terminal, when shipping, then it is held without asking", async () => {
    // given
    const deciding = decidingModule(() => rollout());
    const { context, output } = shipWorld([], { interactive: false, deciding, decided: ["a"] });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · a@0.1.0  held at 10%");
  });

  it("given a build its platform runs, when the person starts it, then no way is asked and the build runs", async () => {
    // given
    const deciding = decidingModule(() =>
      rollout({
        kind: "build",
        options: [{ value: "go", label: "Build", jobs: [jobOn("build a")] }],
      }),
    );
    const { context, prompter, shell } = shipWorld([], { deciding, decided: ["a"] });
    prompter.answer("go", true);

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual(["How far does a@0.1.0 go?", "Ship a@0.1.0 to preview?"]);
    expect(shell.calls.map(({ args }) => args)).toEqual([["build a"]]);
  });
});

describe("Feature: shipping to production only with a person's say-so", () => {
  it("given --yes, when shipping to production, then it refuses and says to run it in a terminal", async () => {
    // given
    const { context, output, ci } = shipWorld(["api"], { yes: true });

    // when
    const ok = await shipTo(context, "production", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "✗ No --yes on production: every production step asks a person.",
    );
    expect(output.lines).toContain("    shiplane ship --channel production");
    expect(ci.received).toEqual([]);
  });

  it("given --yes on a CI runner, when shipping to production, then it deploys without asking, the dispatch being the say-so", async () => {
    // given
    const { context, host, shell } = shipWorld(["api"], { yes: true });
    context.options.ci = true;
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to preview", state: "done" }] });

    // when
    const ok = await shipTo(context, "production", {});

    // then
    expect(ok).toBe(true);
    expect(shell.calls).toHaveLength(1);
  });

  it("given the person types something other than production, when shipping to production, then nothing runs", async () => {
    // given
    const { context, prompter, output } = shipWorld(["api"]);
    prompter.answer("yes");

    // when
    const ok = await shipTo(context, "production", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(prompter.asked).toEqual(['Type "production" to start:']);
    expect(output.lines).toContain("Nothing ran.");
  });

  it("given api on preview and production typed, when shipping to production, then the confirmation defaults to no and it ships", async () => {
    // given
    const { context, prompter, host, ci } = shipWorld(["api"]);
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to preview", state: "done" }] });
    prompter.answer("production", true);
    const question = "Ship api@0.1.0 to production through Fake CI?";

    // when
    const ok = await shipTo(context, "production", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(prompter.initials[question]).toBe(false);
    expect(ci.received.map(({ inputs }) => inputs.destination)).toEqual(["fake/production"]);
  });
});

describe("Feature: declining a ship", () => {
  it("given the person declines preview, when they also decline production, then nothing ships and the run ends fine", async () => {
    // given
    const { context, prompter, output, ci } = shipWorld(["api"]);
    prompter.answer(false, false);

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual([
      "Ship api@0.1.0 to preview through Fake CI?",
      "Ship to production instead?",
    ]);
    expect(output.lines).toContain("Nothing shipped.");
    expect(ci.received).toEqual([]);
  });

  it("given the person declines preview, when they take production instead, then production asks for its name and ships there", async () => {
    // given
    const deciding = decidingModule((tag) => ({
      action: "ship",
      kind: "deploy",
      jobs: [jobOn(`deploy ${tag}`, tag)],
    }));
    const { context, prompter, ci } = shipWorld([], { deciding, decided: ["api"] });
    prompter.answer(false, true, "production", true);

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual([
      "Ship api@0.1.0 to preview through Fake CI?",
      "Ship to production instead?",
      'Type "production" to start:',
      "Ship api@0.1.0 to production through Fake CI?",
    ]);
    expect(ci.received.map(({ inputs }) => inputs.destination)).toEqual(["store/production"]);
  });

  it("given the person declines production, when shipping to production, then preview is never offered instead", async () => {
    // given
    const { context, prompter, host } = shipWorld(["api"]);
    host.seed({ deployments: [{ title: "Deploy api@0.1.0 to preview", state: "done" }] });
    prompter.answer("production", false);

    // when
    const ok = await shipTo(context, "production", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toHaveLength(2);
  });

  it("given no terminal and no --yes, when shipping, then it says to pass --yes and nothing ships", async () => {
    // given
    const { context, output, ci } = shipWorld(["api"], { interactive: false });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("Not a terminal: pass --yes to run it.");
    expect(ci.received).toEqual([]);
  });
});

describe("Feature: running follow-ups once a ship is out", () => {
  /** A feature that keeps what it is told shipped, and comments once per ship. */
  const notes = (told: unknown[]) => [
    {
      type: "feature" as const,
      name: "notes",
      adapters: [],
      afterShip: (_context: unknown, shipped: readonly Shipped[]) => {
        told.push(...shipped.map(({ unit, tag, environment }) => [unit.name, tag, environment]));
        return Promise.resolve([{ label: "comment on #12", run: () => Promise.resolve() }]);
      },
    },
  ];

  it("given a feature that follows up, when api ships from this machine, then it is told what shipped where and its follow-up runs", async () => {
    // given
    const told: unknown[] = [];
    const { context, output } = shipWorld(["api"], { yes: true });
    context.release.features = notes(told);

    // when
    await shipTo(context, "preview", { via: "local" });

    // then
    expect(told).toEqual([["api", "api@0.1.0", "preview"]]);
    expect(output.lines).toContain("  ✓ comment on #12");
  });

  it("given a feature that follows up, when api ships through CI, then nothing follows up from this machine: the runner does once its deploy succeeded", async () => {
    // given
    const told: unknown[] = [];
    const { context, output, ci } = shipWorld(["api"], { yes: true });
    context.release.features = notes(told);

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received).not.toEqual([]);
    expect(told).toEqual([]);
    expect(output.lines).not.toContain("  ✓ comment on #12");
    expect(output.lines).toContain("  · Follow-ups run on Fake CI once each deploy succeeds.");
  });

  it("given a runner shipping api, when its deploy succeeds, then the runner follows it up", async () => {
    // given
    const told: unknown[] = [];
    const { context, output } = shipWorld(["api"], { yes: true });
    context.options.ci = true;
    context.release.features = notes(told);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(told).toEqual([["api", "api@0.1.0", "preview"]]);
    expect(output.lines).toContain("  ✓ comment on #12");
  });
});
