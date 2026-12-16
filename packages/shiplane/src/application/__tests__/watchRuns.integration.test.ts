import { describe, expect, it } from "vitest";

import { testContext, testUnit } from "../../testing/releaseContext";
import { watchRuns } from "../watchRuns";

// After a ship dispatches runs, they are followed together, a row each, each said as it ends.

const SINCE = new Date("2026-10-12T09:00:00Z");

/** A release whose CI pipeline already started a run per unit named, to preview. */
const dispatched = (
  units: string[],
  options: Partial<Parameters<typeof testContext>[0]> = {},
  environment = "preview",
) => {
  const world = testContext({ units: [testUnit("api")], watch: "unset", ...options });
  units.forEach(
    (unit) =>
      void world.ci.dispatch("ship.yml", `${unit}@0.1.0`, {
        units: unit,
        destination: "fake/preview",
      }),
  );
  const watch = () =>
    watchRuns(
      world.context,
      units.map((unit) => ({
        name: `${unit}@0.1.0`,
        tags: [`${unit}@0.1.0`],
        since: SINCE,
        environment,
      })),
    );
  return { ...world, watch };
};

describe("Feature: following the runs a ship started", () => {
  it("given a terminal, when runs started, then all are followed without asking and each is said as it ends", async () => {
    // given
    const { watch, prompter, ci, output } = dispatched(["api", "web"]);

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(true);
    expect(prompter.asked).toEqual([]);
    expect(ci.watched).toEqual(["run-1", "run-2"]);
    expect(output.lines).toContain("✓ api@0.1.0 succeeded  0m00s  https://ci.example/runs/1");
    expect(output.lines).toContain("✓ web@0.1.0 succeeded  0m00s  https://ci.example/runs/2");
    expect(output.lines).not.toContain("    fake-ci runs");
  });

  it("given one run ends while the other goes on, when q is pressed, then following stops and the other's page and command are shown", async () => {
    // given
    const { watch, prompter, ci, output } = dispatched(["api", "web"]);
    ci.seed({ outcomes: { "run-2": "running" } });
    prompter.press("q");

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("✓ api@0.1.0 succeeded  0m00s  https://ci.example/runs/1");
    expect(output.lines).toContain("  · web@0.1.0 still running  https://ci.example/runs/2");
    expect(output.lines).toContain("    fake-ci watch run-2");
    expect(output.lines).not.toContain("    fake-ci watch run-1");
  });

  it("given a run still going, when no key is pressed, then it is read again until it ends", async () => {
    // given
    const { watch, ci, output } = dispatched(["api"]);
    ci.seed({ outcomes: { "run-1": "running" } });
    let reads = 0;
    const read = ci.runDetail;
    ci.runDetail = (run) => {
      reads += 1;
      if (reads === 3) ci.seed({ outcomes: { "run-1": "succeeded" } });
      return read(run);
    };

    // when
    await watch();

    // then
    expect(reads).toBe(3);
    expect(output.lines).toContain("✓ api@0.1.0 succeeded  0m00s  https://ci.example/runs/1");
  });

  it("given runs dispatched, when followed, then a row per run shows its tag, steps done, the step going now and its time", async () => {
    // given
    const { watch, ci, prompter } = dispatched(["api", "web"]);
    ci.seed({
      outcomes: { "run-1": "running" },
      jobs: {
        "run-1": [
          {
            name: "ship",
            state: "running",
            steps: [
              { name: "Checkout", state: "succeeded" },
              { name: "Deploy", state: "running" },
              { name: "Record", state: "waiting" },
            ],
          },
        ],
      },
    });
    prompter.press(...Array.from({ length: 2 }, () => "x"), "q");

    // when
    await watch();

    // then
    expect(prompter.frames.at(-1)).toEqual([
      "  Following 2 runs on Fake CI",
      "  ↑↓ pick   d steps   o open   c cancel   q leave them running",
      "",
      "› ◐ api@0.1.0    1/3  ship › Deploy  0m00s",
      "  ✓ web@0.1.0    1/1  succeeded  0m00s",
    ]);
  });

  it("given one run, when followed, then its row says it all, with its keys under it and no title", async () => {
    // given
    const { watch, ci, prompter } = dispatched(["api"]);
    ci.seed({ outcomes: { "run-1": "running" } });
    prompter.press("x", "q");

    // when
    await watch();

    // then
    expect(prompter.frames.at(-1)).toEqual([
      "  ◐ api@0.1.0    0/1  ship › Ship  0m00s",
      "  d steps   o open   c cancel   q leave it running",
    ]);
  });

  it("given two runs, when the second is picked and d is pressed, then its steps show under it", async () => {
    // given
    const { watch, ci, prompter } = dispatched(["api", "web"]);
    ci.seed({ outcomes: { "run-1": "running", "run-2": "running" } });
    prompter.press("down", "d", "q");

    // when
    await watch();

    // then
    expect(prompter.frames.at(-1)?.slice(3)).toEqual([
      "  ◐ api@0.1.0    0/1  ship › Ship  0m00s",
      "› ◐ web@0.1.0    0/1  ship › Ship  0m00s",
      "      ship  ◐ Ship",
    ]);
  });

  it("given the second run picked, when o is pressed, then its page opens and following goes on", async () => {
    // given
    const { watch, ci, prompter, output } = dispatched(["api", "web"]);
    ci.seed({ outcomes: { "run-2": "running" } });
    prompter.press("down", "o", "q");

    // when
    await watch();

    // then
    expect(ci.opened).toEqual(["run-2"]);
    expect(output.lines).toContain("    fake-ci watch run-2");
  });

  it("given a run failing at a step, when it ends, then the end of its log shows under it, unasked", async () => {
    // given
    const { watch, ci, output } = dispatched(["api"]);
    const log = Array.from({ length: 25 }, (_, line) => `line ${line + 1}`);
    ci.seed({ outcomes: { "run-1": "failed" }, logs: { "run-1": log } });

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(false);
    const at = output.lines.indexOf(
      "✗ api@0.1.0 failed at ship › Ship  0m00s  https://ci.example/runs/1",
    );
    expect(output.lines.slice(at + 1, at + 3)).toEqual(["    │ line 6", "    │ line 7"]);
    expect(output.lines).toContain("    │ line 25");
    expect(output.lines).not.toContain("    │ line 5");
  });

  it("given runs dispatched, when the pipeline has not listed them yet, then each shows as queued", async () => {
    // given
    const { watch, ci, prompter } = dispatched(["api"]);
    ci.seed({ showsRuns: false });

    // when
    await watch();

    // then
    expect(prompter.frames[0]).toContain("  · api@0.1.0  queued");
  });

  it("given a run that fails, when followed, then the ship fails and its page is shown", async () => {
    // given
    const { watch, ci, output } = dispatched(["api", "web"]);
    ci.seed({ outcomes: { "run-1": "failed" } });

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain(
      "✗ api@0.1.0 failed at ship › Ship  0m00s  https://ci.example/runs/1",
    );
    expect(output.lines).toContain("✓ web@0.1.0 succeeded  0m00s  https://ci.example/runs/2");
  });

  it("given the config says watch: false, when runs started in a terminal, then nothing is followed and the command to list runs is shown", async () => {
    // given
    const { watch, ci, output, context } = dispatched(["api"]);
    context.release.watch = false;

    // when
    await watch();

    // then
    expect(ci.watched).toEqual([]);
    expect(output.lines).toContain("    fake-ci runs");
  });

  it("given the config says watch: false, when --watch is passed, then the flag wins and the run is followed", async () => {
    // given
    const { watch, ci, context } = dispatched(["api"], { watch: true });
    context.release.watch = false;

    // when
    await watch();

    // then
    expect(ci.watched).toEqual(["run-1"]);
  });

  it("given --no-watch, when runs started in a terminal, then nothing is followed", async () => {
    // given
    const { watch, ci } = dispatched(["api"], { watch: false });

    // when
    await watch();

    // then
    expect(ci.watched).toEqual([]);
  });

  it("given no terminal, when runs started, then nothing is followed unless --watch or --yes says so", async () => {
    // given
    const quiet = dispatched(["api"], { interactive: false });
    const told = dispatched(["api"], { interactive: false, watch: true });
    const yes = dispatched(["api"], { interactive: false, yes: true });

    // when
    await quiet.watch();
    await told.watch();
    await yes.watch();

    // then
    expect(quiet.ci.watched).toEqual([]);
    expect(quiet.output.lines).toContain("    fake-ci runs");
    expect(told.ci.watched).toEqual(["run-1"]);
    expect(yes.ci.watched).toEqual(["run-1"]);
  });

  it("given the pipeline shows no run yet, when asked to follow, then it says so and shows the runs command", async () => {
    // given
    const { watch, ci, output } = dispatched(["api"]);
    ci.seed({ showsRuns: false });

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(true);
    expect(ci.watched).toEqual([]);
    expect(output.lines).toContain("  Fake CI shows no run yet: follow it later.");
    expect(output.lines).toContain("    fake-ci runs");
  });

  it("given a run going, when c is pressed and the person says no, then nothing is cancelled", async () => {
    // given
    const { watch, ci, prompter } = dispatched(["api"]);
    ci.seed({ outcomes: { "run-1": "running" } });
    prompter.press("c", "q").answer(false);

    // when
    const ok = await watch();

    // then
    expect(prompter.asked).toEqual(["Cancel api@0.1.0's run on preview?"]);
    expect(ok).toBe(true);
    expect(ci.watched).toEqual(["run-1"]);
  });

  it("given two runs going on preview, when the second is picked and its cancel confirmed, then only it is cancelled and the ship fails", async () => {
    // given
    const { watch, ci, prompter, output } = dispatched(["api", "web"]);
    ci.seed({ outcomes: { "run-1": "running", "run-2": "running" } });
    prompter.press("down", "c", null, "q").answer(true);

    // when
    const ok = await watch();

    // then
    expect(ok).toBe(false);
    expect(output.lines).toContain("■ web@0.1.0 cancelled  0m00s  https://ci.example/runs/2");
    expect(output.lines).toContain("  · api@0.1.0 still running  https://ci.example/runs/1");
  });

  it("given a run going on production, when c is pressed, then production must be typed before it is cancelled", async () => {
    // given
    const { watch, ci, prompter, output } = dispatched(["api"], {}, "production");
    ci.seed({ outcomes: { "run-1": "running" } });
    prompter.press("c", null).answer("production");

    // when
    const ok = await watch();

    // then
    expect(prompter.asked).toEqual(['Type "production" to cancel api@0.1.0\'s run:']);
    expect(ok).toBe(false);
    expect(output.lines).toContain("■ api@0.1.0 cancelled  0m00s  https://ci.example/runs/1");
  });
});
