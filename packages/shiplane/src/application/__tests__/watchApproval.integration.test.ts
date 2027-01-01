import { describe, expect, it } from "vitest";

import type { Progress } from "../../ports/delivery.port";
import { shipTo } from "../ship";
import { decidingModule, jobOn, SHIP_YML, shipWorld } from "./shipWorld";

// After a ship uploads a version a person approves, the approval is waited for at a terminal.

const AWAITS = "approve it on the store";

/**
 * A release of sdk whose module stages a version for approval, over a platform that answers
 * `progress` from the script given, its last answer repeated.
 */
const staging = (
  script: Progress[],
  {
    interactive = true,
    watch = true,
    ci = false,
    published = false,
  }: {
    interactive?: boolean;
    watch?: boolean | "unset";
    ci?: boolean;
    /** An npm-like package, built first: a ship may publish it from a CI run. */
    published?: boolean;
  } = {},
) => {
  const answers = [...script];
  let last: Progress = "running";
  let looks = 0;
  const world = shipWorld([], {
    yes: !interactive,
    interactive,
    deciding: decidingModule(
      () => ({
        action: "ship",
        kind: "publish",
        jobs: [
          {
            ...jobOn("stage sdk"),
            record: true,
            awaitsApproval: AWAITS,
            ...(published ? { needsBuild: true } : {}),
          },
        ],
      }),
      {
        ...(published ? { kind: "published-package" as const } : {}),
        progress: () => {
          looks += 1;
          // Each answer once, the last one for good.
          last = answers.shift() ?? last;
          return Promise.resolve(last);
        },
      },
    ),
    decided: ["sdk"],
  });
  // The config says whether approvals are waited for; no flag was passed.
  world.context.options = { ...world.context.options, ci };
  delete world.context.options.watch;
  if (watch === "unset") delete world.context.release.watch;
  else world.context.release.watch = watch;
  if (interactive) world.prompter.answer(true);
  const record = () => [...world.host.records.values()].find(({ ref }) => ref === "sdk@0.1.0");
  return { ...world, record, looks: () => looks };
};

describe("Feature: waiting for the approval a ship asked for", () => {
  it("given nobody waits, when a version is staged, then the code host is told it went fine, and it still waits for its approval", async () => {
    // given
    const { context, host, record } = staging(["running"], { interactive: false });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(host.received).toEqual([
      { type: "record", ref: "sdk@0.1.0", destination: "store/preview", awaits: AWAITS },
    ]);
    expect(record()?.status).toBe("in-progress");
  });

  it("given a terminal and watch: true, when the version goes live, then its record closes as a success and its page is said", async () => {
    // given
    const { context, output, prompter, record, looks } = staging([
      "running",
      "running",
      "deployed",
    ]);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(record()?.status).toBe("success");
    expect(looks()).toBe(3);
    expect(prompter.frames[0]).toEqual([
      `  ◐ sdk@0.1.0  ${AWAITS}  0m00s`,
      "  q leave it to the next run",
    ]);
    expect(output.lines).toContain("  ✓ sdk@0.1.0 is on preview");
    expect(output.lines.some((line) => line.includes("still waits for you"))).toBe(false);
  });

  it("given a CI run staged the version, when the run succeeds and the version goes live, then this terminal closes its record as a success", async () => {
    // given
    const { context, source, ci, output, record } = staging(["running", "deployed"], {
      published: true,
    });
    source.seed({ files: { [`sdk@0.1.0:${SHIP_YML}`]: "store/preview" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received).toHaveLength(1);
    expect(record()?.status).toBe("success");
    expect(output.lines).toContain("  ✓ sdk@0.1.0 is on preview");
  });

  it("given the CI run that should stage the version fails, when shipped, then no approval is waited for", async () => {
    // given
    const { context, source, ci, looks } = staging(["deployed"], { published: true });
    source.seed({ files: { [`sdk@0.1.0:${SHIP_YML}`]: "store/preview" } });
    ci.seed({ outcomes: { "run-1": "failed" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received).toHaveLength(1);
    expect(looks()).toBe(0);
  });

  it("given the platform is sure the upload is gone, when watching, then it was refused: its record closes as failed", async () => {
    // given
    const { context, output, record, host } = staging(["running", "absent"]);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(record()?.status).toBe("failed");
    expect(host.received).toContainEqual(
      expect.objectContaining({ type: "record-failure", description: "Refused on store" }),
    );
    expect(output.lines).toContain(
      "  ✗ sdk@0.1.0 is gone from store: refused, or never uploaded. The same version is offered again.",
    );
  });

  it("given nobody approves, when ten minutes pass, then the watch stops and one line leaves the record to the next run", async () => {
    // given
    const { context, output, record, looks } = staging(["running"]);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(looks()).toBe(30);
    expect(record()?.status).toBe("in-progress");
    expect(output.lines).toContain(
      `  · sdk@0.1.0 still waits for you: ${AWAITS}. The next run closes its record.`,
    );
  });

  it("given the platform cannot say, when watching, then it is asked again until it can", async () => {
    // given
    const { context, record, looks } = staging(["unknown", "unknown", "deployed"]);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(looks()).toBe(3);
    expect(record()?.status).toBe("success");
  });

  it("given q is pressed, when watching, then the watch stops at once and the record is left to the next run", async () => {
    // given
    const { context, output, prompter, record, looks } = staging(["running"]);
    prompter.press("q");

    // when
    await shipTo(context, "preview", {});

    // then
    expect(looks()).toBe(1);
    expect(record()?.status).toBe("in-progress");
    expect(output.lines).toContain(
      `  · sdk@0.1.0 still waits for you: ${AWAITS}. The next run closes its record.`,
    );
  });

  it.each([
    ["without a terminal", { interactive: false }],
    ["when the release does not say watch: true", { watch: "unset" as const }],
    ["when the release says watch: false", { watch: false }],
    ["on a CI runner", { ci: true }],
  ])("given a staged version, when shipping %s, then nothing is waited for", async (_, options) => {
    // given
    const { context, prompter, record, looks } = staging(["deployed"], options);

    // when
    await shipTo(context, "preview", {});

    // then
    expect(looks()).toBe(0);
    expect(prompter.frames).toEqual([]);
    expect(record()?.status).toBe("in-progress");
  });
});
