import { describe, expect, it } from "vitest";

import { shipTo } from "../ship";
import { checkoutOf, decidingModule, jobOn, SHIP_YML, shipWorld } from "./shipWorld";

// How each unit ships: through the CI pipeline or from this machine, forced, said or asked.

describe("Feature: shipping through the CI pipeline", () => {
  it("given api tagged with ship.yml on its tag, when shipped through CI with --yes, then ship.yml is dispatched on the tag to its destination and the commands to follow it are shown", async () => {
    // given
    const { context, ci, output, progress } = shipWorld(["api"], { yes: true });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(ci.received).toEqual([
      {
        type: "dispatch",
        workflow: "ship.yml",
        ref: "api@0.1.0",
        inputs: { units: "api", destination: "fake/preview" },
      },
    ]);
    expect(progress.events).toContainEqual({
      kind: "during",
      mood: "working",
      text: "ship api from api@0.1.0 (ship.yml)",
      step: { index: 0, total: 1 },
    });
    expect(output.lines).toContain("✓ Triggered. api@0.1.0, shipping to preview on their own.");
    expect(output.lines).toContain("    fake-ci runs");
  });

  it("given api and web tagged on one commit, when shipped through CI, then one run ships both from the first tag", async () => {
    // given
    const { context, ci, source } = shipWorld(["api", "web"], { yes: true });
    source.seed({ tags: { "api@0.1.0": "same", "web@0.1.0": "same" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received).toEqual([
      {
        type: "dispatch",
        workflow: "ship.yml",
        ref: "api@0.1.0",
        inputs: { units: "api web", destination: "fake/preview" },
      },
    ]);
  });

  it("given api and a on two platforms tagged on one commit, when shipped through CI, then each platform gets its own run, at its own destination", async () => {
    // given
    const deciding = decidingModule((tag) => ({
      action: "ship",
      kind: "deploy",
      jobs: [jobOn(`ship ${tag}`, tag)],
    }));
    const { context, ci, source } = shipWorld(["api"], { yes: true, deciding, decided: ["a"] });
    source.seed({ tags: { "api@0.1.0": "same", "a@0.1.0": "same" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received.map(({ ref, inputs }) => [ref, inputs.units, inputs.destination])).toEqual([
      ["api@0.1.0", "api", "fake/preview"],
      ["a@0.1.0", "a", "store/preview"],
    ]);
  });

  it("given api and web tagged on two commits, when shipped through CI, then each tag gets its own run, in order", async () => {
    // given
    const { context, ci } = shipWorld(["api", "web"], { yes: true });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received.map(({ ref, inputs }) => [ref, inputs.units])).toEqual([
      ["api@0.1.0", "api"],
      ["web@0.1.0", "web"],
    ]);
  });

  it("given a job the CI pipeline runs from main, when shipped through CI, then each run goes on main, never on a tag's commit", async () => {
    // given
    const deciding = decidingModule((tag) => ({
      action: "ship",
      kind: "deploy",
      jobs: [jobOn(`ship ${tag}`, "main")],
    }));
    const { context, ci, source } = shipWorld([], { yes: true, deciding, decided: ["a", "b"] });
    source.seed({ files: { [`main:${SHIP_YML}`]: "on: dispatch" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received.map(({ ref, inputs }) => [ref, inputs.units])).toEqual([["main", "a b"]]);
  });

  it("given the dispatch fails, when shipped through CI, then the ship fails, says why and offers every tag of that run again", async () => {
    // given
    const { context, ci, source, output } = shipWorld(["api", "web"], { yes: true });
    source.seed({ tags: { "api@0.1.0": "same", "web@0.1.0": "same" } });
    ci.dispatch = () => Promise.reject(new Error("HTTP 422"));

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "✗ ship api, web from api@0.1.0 (ship.yml) failed: HTTP 422, nothing after it ran.",
    );
    expect(output.lines).toContain(
      "    Run shiplane again: it offers api@0.1.0 and web@0.1.0 again",
    );
    expect(output.text).not.toContain("Triggered");
  });
});

describe("Feature: forcing a way that cannot ship an app", () => {
  it("given no ship.yml anywhere, when forced through CI, then api is skipped with what to do instead, nothing runs and the run fails", async () => {
    // given
    const { context, ci, source, output } = shipWorld(["api"], { yes: true });
    source.seed({ files: {} });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain("  ! api@0.1.0  no ship.yml: ship it from this machine");
    expect(ci.received).toEqual([]);
  });

  it("given ship.yml on main but not on api's tag, when forced through CI, then api is skipped as older than ship.yml", async () => {
    // given
    const { context, source, output } = shipWorld(["api"], { yes: true });
    source.seed({ files: { [`main:${SHIP_YML}`]: "on: dispatch" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(output.lines).toContain("  ! api@0.1.0  predates ship.yml: ship it from this machine");
  });

  it("given a job only this machine can run, when forced through CI, then it is skipped with that reason", async () => {
    // given
    const deciding = decidingModule(() => ({
      action: "ship",
      kind: "deploy",
      jobs: [jobOn("deploy a")],
    }));
    const { context, output } = shipWorld([], { yes: true, deciding, decided: ["a"] });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(output.lines).toContain(
      "  ! a@0.1.0  only ships from this machine: ship it from this machine",
    );
  });

  it("given main moved past api's tag, when forced from this machine, then its job runs in a fresh checkout of the tag, installed first, and the checkout is removed", async () => {
    // given
    const { context, source, shell, files } = shipWorld(["api"], { yes: true });
    files.write("pnpm-lock.yaml", "");
    source.seed({ diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(true);
    const root = checkoutOf(source, "api@0.1.0");
    expect(shell.calls).toEqual([
      { command: "pnpm", args: ["install", "--frozen-lockfile"], cwd: root },
      { command: "echo", args: ["deploy", "acme-api", "api@0.1.0"], cwd: root },
    ]);
    expect(source.received).toContainEqual({ type: "remove-checkout", root });
  });

  it("given main moved past api's tag and its deploy exits with 1, when forced from this machine, then the checkout of the tag is still removed", async () => {
    // given
    const { context, source, shell } = shipWorld(["api"], { yes: true });
    source.seed({ diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });
    shell.seedOnce("echo deploy acme-api", { status: 1 });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(false);
    const root = checkoutOf(source, "api@0.1.0");
    expect(source.received).toContainEqual({ type: "remove-checkout", root });
  });

  it("given main moved past api's tag and uncommitted changes here, when forced from this machine, then it still ships: the checkout of the tag is apart from them", async () => {
    // given
    const { context, source, shell } = shipWorld(["api"], { yes: true });
    source.seed({ clean: false, diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(true);
    expect(shell.calls.map(({ args }) => args.join(" "))).toContain("deploy acme-api api@0.1.0");
  });
});

describe("Feature: shipping from this machine", () => {
  it("given api tagged and main unmoved, when shipped from this machine, then its job runs at the root and the deploy is recorded", async () => {
    // given
    const { context, shell, host, output, ci } = shipWorld(["api"], { yes: true });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(true);
    expect(shell.calls).toEqual([
      { command: "echo", args: ["deploy", "acme-api", "api@0.1.0"], cwd: "/repo" },
    ]);
    expect(host.received).toEqual([
      {
        type: "record",
        ref: "api@0.1.0",
        destination: "fake/preview",
        url: "https://acme-api.host.test",
      },
    ]);
    expect(ci.received).toEqual([]);
    expect(output.lines).not.toContain("    fake-ci runs");
  });

  it("given a run at one destination, when it ships, then only that platform's apps ship, recorded there", async () => {
    // given
    const deciding = decidingModule((tag) => ({
      action: "ship",
      kind: "deploy",
      jobs: [{ ...jobOn(`ship ${tag}`), record: true }],
    }));
    const { context, host, output } = shipWorld(["api"], { yes: true, deciding, decided: ["a"] });

    // when
    const ok = await shipTo(context, "fake/preview", { via: "local" });

    // then
    expect(ok).toBe(true);
    expect(host.received).toEqual([
      {
        type: "record",
        ref: "api@0.1.0",
        destination: "fake/preview",
        url: "https://acme-api.host.test",
      },
    ]);
    expect(output.text).not.toContain("a@0.1.0");
  });

  it("given uncommitted changes, when shipped from this machine, then it refuses before anything runs", async () => {
    // given
    const { context, source, shell, output } = shipWorld(["api"], { yes: true });
    source.seed({ clean: false });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "✗ Uncommitted changes: this machine ships its checkout: commit or stash them first.",
    );
    expect(shell.calls).toEqual([]);
  });

  it("given uncommitted changes, when shipped through CI, then they do not matter", async () => {
    // given
    const { context, source, ci } = shipWorld(["api"], { yes: true });
    source.seed({ clean: false });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(ci.received).toHaveLength(1);
  });

  it("given api's deploy exits with 1, when shipped from this machine, then web never runs and api is offered again", async () => {
    // given
    const { context, shell, output } = shipWorld(["api", "web"], { yes: true });
    shell.seedOnce("echo deploy acme-api", { status: 1 });

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "✗ deploy api@0.1.0 to acme-api (fake) failed: echo exited with 1, nothing after it ran.",
    );
    expect(output.lines).toContain("    Run shiplane again: it offers api@0.1.0 again");
    expect(shell.calls.map(({ args }) => args[1])).toEqual(["acme-api"]);
  });

  it("given api's deploy exits with 1, when shipped from this machine, then it says api@0.1.0 stays released, so its tag is kept, not deleted", async () => {
    // given
    const { context, shell, output } = shipWorld(["api"], { yes: true });
    shell.seedOnce("echo deploy acme-api", { status: 1 });

    // when
    await shipTo(context, "preview", { via: "local" });

    // then
    expect(output.lines).toEqual(
      expect.arrayContaining([
        "    api@0.1.0 stays released: keep its tag and release notes, nothing needs deleting.",
        "    Run shiplane again: it offers api@0.1.0 again",
        "    A fix to its own code needs a new version instead.",
      ]),
    );
  });

  it("given the run that ships api and web fails on CI, when followed, then it says both stay released and a rerun offers them again", async () => {
    // given
    const { context, ci, source, output } = shipWorld(["api", "web"], { yes: true });
    source.seed({ tags: { "api@0.1.0": "same", "web@0.1.0": "same" } });
    ci.seed({ outcomes: { "run-1": "failed" } });
    context.options.watch = true;

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(output.lines).toEqual(
      expect.arrayContaining([
        "    api@0.1.0 and web@0.1.0 stay released: keep their tags and release notes, nothing needs deleting.",
        "    Run shiplane again: it offers api@0.1.0 and web@0.1.0 again",
        "    A fix to their own code needs a new version instead.",
      ]),
    );
  });
});

describe("Feature: being told the only way an app can ship", () => {
  it("given no ship.yml, when shipping with no way given, then it says api ships from this machine and asks to ship it that way", async () => {
    // given
    const { context, source, shell, prompter, output } = shipWorld(["api"]);
    source.seed({ files: {} });
    prompter.answer(true);

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  · api@0.1.0  no ship.yml: ships from this machine");
    expect(prompter.asked).toEqual(["Ship api@0.1.0 to preview through this machine?"]);
    expect(prompter.initials["Ship api@0.1.0 to preview through this machine?"]).toBe(true);
    expect(shell.calls).toHaveLength(1);
  });

  it("given main moved past api's tag, when shipping with no way given, then the person picks the way, this machine shipping from a fresh checkout of the tag", async () => {
    // given
    const { context, source, prompter, ci } = shipWorld(["api"]);
    source.seed({ diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });
    prompter.answer("ci", true);
    const question = "How should api@0.1.0 ship to preview?";

    // when
    await shipTo(context, "preview", {});

    // then
    expect(prompter.asked[0]).toBe(question);
    expect(prompter.choices[question]?.find(({ value }) => value === "local")?.hint).toBe(
      "main moved past it: runs in a fresh checkout of api@0.1.0, no Fake CI minutes",
    );
    expect(ci.received).toHaveLength(1);
  });

  it("given no terminal and main moved past api's tag, when shipping with no way given, then it ships through the CI pipeline as before", async () => {
    // given
    const { context, source, ci, output } = shipWorld(["api"], { yes: true, interactive: false });
    source.seed({ diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(output.lines).toContain("  · api@0.1.0  main moved past it: ships through Fake CI");
    expect(ci.received).toHaveLength(1);
  });

  it("given no terminal, main moved and no ship.yml for api, when shipping api and web, then api cannot ship, web still ships and the ship fails", async () => {
    // given
    const { context, source, shell, output } = shipWorld(["api", "web"], {
      yes: true,
      interactive: false,
    });
    source.seed({
      files: { [`web@0.1.0:${SHIP_YML}`]: "on: dispatch" },
      diffs: {
        "api@0.1.0..HEAD": ["apps/api/src/server.ts"],
        "web@0.1.0..HEAD": ["apps/api/src/server.ts"],
      },
    });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "  ✗ api@0.1.0  no ship.yml, and main moved past it: nothing can ship it",
    );
    expect(output.text).toContain("pnpm shiplane doctor  adds it, for the next version");
    expect(output.lines).toContain("✓ Triggered. web@0.1.0, shipping to preview on their own.");
    expect(shell.calls).toEqual([]);
  });

  it("given no terminal and the only app cannot ship either way, when shipping, then nothing is asked and the ship fails", async () => {
    // given
    const { context, source, prompter } = shipWorld(["api"], { interactive: false });
    source.seed({ files: {}, diffs: { "api@0.1.0..HEAD": ["apps/api/src/server.ts"] } });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(prompter.asked).toEqual([]);
  });
});

describe("Feature: choosing how each app ships when both ways can", () => {
  it("given both ways open for api and web, when the person picks CI for api and this machine for web, then each ships its own way", async () => {
    // given
    const { context, prompter, shell, ci, progress } = shipWorld(["api", "web"]);
    prompter.answer("ci", "local", true);
    const question = "Ship api@0.1.0 (Fake CI), web@0.1.0 (this machine) to preview?";

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual([
      "How should api@0.1.0 ship to preview?",
      "How should web@0.1.0 ship to preview?",
      question,
    ]);
    expect(ci.received.map(({ ref }) => ref)).toEqual(["api@0.1.0"]);
    expect(shell.calls.map(({ args }) => args[2])).toEqual(["web@0.1.0"]);
    expect(progress.events.filter(({ kind }) => kind === "during").slice(-2)).toEqual([
      {
        kind: "during",
        mood: "working",
        text: "deploy web@0.1.0 to acme-web (fake)",
        step: { index: 0, total: 2 },
      },
      {
        kind: "during",
        mood: "working",
        text: "ship api from api@0.1.0 (ship.yml)",
        step: { index: 1, total: 2 },
      },
    ]);
  });

  it("given both ways open and the config ships through CI, when shipping, then only the confirmation is asked", async () => {
    // given
    const { context, prompter, ci } = shipWorld(["api"]);
    context.release.via = "ci";
    prompter.answer(true);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(prompter.asked).toEqual(["Ship api@0.1.0 to preview through Fake CI?"]);
    expect(ci.received).toHaveLength(1);
  });

  it("given both ways open, when the person cancels the way question, then nothing ships and the run is fine", async () => {
    // given
    const { context, prompter, ci, shell, output } = shipWorld(["api"]);
    prompter.answer(null);

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("  Nothing shipped.");
    expect(ci.received).toEqual([]);
    expect(shell.calls).toEqual([]);
  });

  it("given both ways open and no terminal, when shipping, then it fails and asks to say how to ship", async () => {
    // given
    const { context, output } = shipWorld(["api"], { interactive: false });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain("✗ Not a terminal: say how to ship.");
    expect(output.lines).toContain("  Nothing shipped.");
  });

  it("given a CI runner, when shipping through CI, then the runner deploys itself and dispatches nothing", async () => {
    // given
    const { context, ci, shell } = shipWorld(["api"], { yes: true });
    context.options.ci = true;

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(ci.received).toEqual([]);
    expect(shell.calls).toHaveLength(1);
  });
});
