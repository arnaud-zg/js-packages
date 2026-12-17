import { describe, expect, it } from "vitest";

import type { RecordDetails, SavedDeploy } from "../../domain/deployRecord";
import type { Progress } from "../../ports/delivery.port";
import type { SetupContext } from "../setupContext";
import { testContext, testUnit } from "../../testing/releaseContext";
import { doctor } from "../doctor";
import { decidingModule } from "./shipWorld";

// `shiplane doctor` settles every ship left in progress, on every destination of the path, and asks nothing.

const AWAITS = "approve sdk on the store";
const RUN = "https://ci.example/runs/7";

const details = (overrides: Partial<RecordDetails> = {}): RecordDetails => ({
  format: 1,
  unit: "sdk",
  version: "0.1.0",
  branch: "main",
  environment: "production",
  provider: "store",
  target: "sdk",
  url: null,
  via: "local",
  ...overrides,
});

/** A release of sdk over a platform that answers `progress`, with doctor composed on it. */
const clinic = (progress: Progress, { interactive = true } = {}) => {
  const world = testContext({
    units: [testUnit("sdk", { module: "deciding" })],
    modules: [
      decidingModule(() => ({ action: "none", status: "left alone" }), {
        progress: () => Promise.resolve(progress),
      }),
    ],
    interactive,
    yes: true,
  });
  const { context, output, prompter, host, shell, ci } = world;
  const setup: SetupContext = {
    root: "/repo",
    files: context.files,
    shell,
    prompter,
    output,
    adapters: [],
    load: () => Promise.resolve(context.release),
    compose: () => context,
  };
  const leave = (saved: Partial<SavedDeploy> & { details?: RecordDetails } = {}) =>
    host.leave({
      ref: "sdk@0.1.0",
      destination: "store/production",
      details: details(),
      at: "2026-10-12T08:00:00Z",
      ...saved,
    });
  const records = () =>
    output.lines.filter((line) => line.startsWith("│  ") && /^│ {2}[✓✗○!?]/.test(line));
  return {
    setup,
    output,
    prompter,
    host,
    ci,
    leave,
    records,
    status: (id: string) => host.records.get(id)?.status,
  };
};

describe("Feature: doctor settles the ships left in progress", () => {
  it("given a staged version approved on its platform since, when doctor runs, then its record closes as a success and says so", async () => {
    // given
    const { setup, leave, status, records } = clinic("deployed");
    const id = leave({ details: details({ awaits: AWAITS }) });

    // when
    const ok = await doctor(setup);

    // then
    expect(ok).toBe(true);
    expect(status(id)).toBe("success");
    expect(records()).toEqual(["│  ✓ sdk@0.1.0 is on production"]);
  });

  it("given a staged version its platform no longer holds, when doctor runs later, then its record closes as failed and the line names the ship that offers it again", async () => {
    // given
    const { setup, leave, status, records } = clinic("absent");
    const id = leave({ details: details({ awaits: AWAITS }) });

    // when
    await doctor(setup);

    // then
    expect(status(id)).toBe("failed");
    expect(records()).toEqual([
      "│  ✗ sdk@0.1.0 is gone from store: refused, or never uploaded. The same version is offered again.  next: shiplane --to production",
    ]);
  });

  it("given a version still waiting for approval, when doctor runs, then its record stays open and the line says what waits, and since when", async () => {
    // given
    const { setup, leave, status, records } = clinic("running");
    const id = leave({ details: details({ awaits: AWAITS }) });

    // when
    await doctor(setup);

    // then
    expect(status(id)).toBe("in-progress");
    expect(records()).toEqual([`│  ✓ sdk@0.1.0 is uploaded: ${AWAITS}  1h ago`]);
  });

  it("given a version that has waited more than a week for approval, when doctor runs, then its line is flagged", async () => {
    // given
    const { setup, leave, records } = clinic("running");
    leave({ details: details({ awaits: AWAITS }), at: "2026-10-04T09:00:00Z" });

    // when
    await doctor(setup);

    // then
    expect(records()).toEqual([`│  ! sdk@0.1.0 is uploaded: ${AWAITS}  8d ago`]);
  });

  it.each([
    ["without a terminal", false],
    ["with --yes", true],
  ])(
    "given a ship nobody can check, when doctor runs %s, then it asks nothing, leaves the record open and names the command that asks",
    async (_, interactive) => {
      // given
      const { setup, leave, status, records, prompter } = clinic("unknown", { interactive });
      const id = leave();

      // when
      const ok = await doctor(setup);

      // then
      expect(ok).toBe(true);
      expect(prompter.asked).toEqual([]);
      expect(status(id)).toBe("in-progress");
      expect(records()).toEqual([
        "│  ? sdk@0.1.0 was cut off on this machine 1h ago, and store can't say if it finished.  next: shiplane --to production",
      ]);
    },
  );

  it("given a ship through the CI pipeline whose run failed, when doctor runs, then its record closes as failed", async () => {
    // given
    const { setup, leave, status, records, ci } = clinic("absent");
    const id = leave({ details: details({ via: "ci" }), logUrl: RUN });
    ci.seed({ outcomes: { "run-7": "failed" } });

    // when
    await doctor(setup);

    // then
    expect(status(id)).toBe("failed");
    expect(records()).toEqual([
      "│  ✗ sdk@0.1.0 failed on production 1h ago  next: shiplane --to production",
    ]);
  });

  it("given ships left in progress on two steps, when doctor runs, then every destination of the path is settled", async () => {
    // given
    const { setup, leave, status } = clinic("deployed");
    const preview = leave({
      destination: "store/preview",
      details: details({ environment: "preview", version: "0.1.0-preview.0" }),
      ref: "sdk@0.1.0-preview.0",
    });
    const production = leave({ details: details({ awaits: AWAITS }) });

    // when
    await doctor(setup);

    // then
    expect(status(preview)).toBe("success");
    expect(status(production)).toBe("success");
  });

  it("given no ship left in progress, when doctor runs, then the section says so", async () => {
    // given
    const { setup, output } = clinic("deployed");

    // when
    await doctor(setup);

    // then
    expect(output.lines).toContain("│  Records  none left in progress");
  });

  it("given deployments that cannot be read, when doctor runs, then it says so and still passes", async () => {
    // given
    const { setup, host, output } = clinic("deployed");
    host.failDeployments(new Error("HTTP 403"));

    // when
    const ok = await doctor(setup);

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain("│  ! Records  can't read Fake Host deployments: HTTP 403");
  });
});
