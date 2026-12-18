import { describe, expect, it } from "vitest";

import type { RecordDetails, SavedDeploy } from "../../domain/deployRecord";
import { shipTo } from "../ship";
import { decidingModule, jobOn, shipWorld } from "./shipWorld";

// A ship starts and returns: the next run finds its record in progress and checks how it ended.

const details = (overrides: Partial<RecordDetails> = {}): RecordDetails => ({
  format: 1,
  unit: "api",
  version: "0.1.0",
  branch: "main",
  environment: "preview",
  provider: "fake",
  target: "acme-api",
  url: null,
  via: "ci",
  ...overrides,
});

const left = { ref: "api@0.1.0", destination: "fake/preview" };
const RUN = "https://ci.example/runs/7";

describe("Feature: every ship is recorded before it starts", () => {
  it("given a ship through the CI pipeline, when it is dispatched, then its record says what ships and where, in progress", async () => {
    // given
    const { context, host } = shipWorld(["api"], { yes: true });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect([...host.records.values()]).toMatchObject([
      {
        ...left,
        status: "in-progress",
        details: details({ target: "acme-api", url: "https://acme-api.host.test" }),
      },
    ]);
  });

  it("given a record the host refuses, when shipping through the CI pipeline, then nothing is dispatched", async () => {
    // given
    const { context, host, ci } = shipWorld(["api"], { yes: true });
    host.failRecord(new Error("HTTP 403"));

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(ci.received).toEqual([]);
  });

  it("given a pipeline that refuses the dispatch, when shipping, then the record closes as failed", async () => {
    // given
    const { context, host, ci } = shipWorld(["api"], { yes: true });
    ci.dispatch = () => Promise.reject(new Error("HTTP 422"));

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect([...host.records.values()].map(({ status }) => status)).toEqual(["failed"]);
  });

  it("given a record opened by the dispatch, when the runner ships, then it takes that one over, links its run and closes it", async () => {
    // given
    const { context, host, ci } = shipWorld(["api"], { yes: true });
    host.leave({ ...left, details: details() });
    ci.seed({ runUrl: RUN });
    context.options.ci = true;

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect([...host.records.values()]).toMatchObject([{ status: "success", logUrl: RUN }]);
  });
});

describe("Feature: the next run checks a ship left in progress", () => {
  it("given its run still going, when shipping again, then it says so and starts no second ship", async () => {
    // given
    const { context, host, ci, output } = shipWorld(["api"], { yes: true });
    host.leave({ ...left, details: details(), logUrl: RUN });
    ci.seed({ outcomes: { "run-7": "running" } });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(true);
    expect(output.lines).toContain(
      "  ○ api@0.1.0 is still shipping to preview, started 10 min ago. Run it again once it is done.",
    );
    expect(ci.received).toEqual([]);
  });

  it("given its run succeeded, when shipping again, then the record closes as a success and nothing ships twice", async () => {
    // given
    const { context, host, ci, output } = shipWorld(["api"], { yes: true });
    const id = host.leave({ ...left, details: details(), logUrl: RUN });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(host.records.get(id)?.status).toBe("success");
    expect(output.lines).toContain("  ✓ api@0.1.0 is on preview");
    expect(ci.received).toEqual([]);
  });

  it("given its run failed, when shipping again, then the record closes as failed and the same version ships again", async () => {
    // given
    const { context, host, ci, output } = shipWorld(["api"], { yes: true });
    const id = host.leave({ ...left, details: details(), logUrl: RUN });
    ci.seed({ outcomes: { "run-7": "failed" } });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(host.records.get(id)?.status).toBe("failed");
    expect(output.lines).toContain("  ✗ api@0.1.0 failed on preview 10 min ago");
    expect(ci.received).toHaveLength(1);
  });

  it("given a dispatch a minute old no run took over yet, when shipping again, then it counts as still shipping", async () => {
    // given
    const { context, host, ci } = shipWorld(["api"], { yes: true });
    host.leave({ ...left, details: details(), at: "2026-10-12T08:59:00Z" });

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ci.received).toEqual([]);
  });

  it("given a ship cut off on this machine, when the person says it never finished, then the same version ships again", async () => {
    // given
    const { context, host, ci, prompter } = shipWorld(["api"]);
    const id = host.leave({ ...left, details: details({ via: "local" }) });
    prompter.answer("failed", true);

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(host.records.get(id)?.status).toBe("failed");
    expect(ci.received).toHaveLength(1);
  });

  it("given a ship cut off on this machine, when the person says it runs, then it is marked done and nothing ships", async () => {
    // given
    const { context, host, ci, prompter } = shipWorld(["api"]);
    const id = host.leave({ ...left, details: details({ via: "local" }) });
    prompter.answer("deployed");

    // when
    await shipTo(context, "preview", { via: "ci" });

    // then
    expect(host.records.get(id)?.status).toBe("success");
    expect(ci.received).toEqual([]);
  });

  it("given a ship nobody can check and nobody to ask, when shipping again, then it stops and ships nothing", async () => {
    // given
    const { context, host, ci, output } = shipWorld(["api"], { yes: true, interactive: false });
    const id = host.leave({ ...left, details: details({ via: "local" }) });

    // when
    const ok = await shipTo(context, "preview", { via: "ci" });

    // then
    expect(ok).toBe(false);
    expect(host.records.get(id)?.status).toBe("in-progress");
    expect(output.text).toContain(
      "api@0.1.0 was cut off on this machine 10 min ago, and fake can't say if it finished.",
    );
    expect(ci.received).toEqual([]);
  });

  it("given a unit whose own platform says it is live, when a local ship was cut off, then the record closes without asking", async () => {
    // given
    const { context, host } = shipWorld([], {
      yes: true,
      deciding: decidingModule(() => ({ action: "none", status: "on the store" }), {
        live: () => Promise.resolve(true),
      }),
      decided: ["mobile"],
    });
    const id = host.leave({
      ref: "mobile@0.1.0",
      destination: "store/preview",
      details: details({ unit: "mobile", provider: "store", via: "local" }),
    });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(host.records.get(id)?.status).toBe("success");
  });

  describe("given a local ship still open that its platform does not have", () => {
    const open = (overrides: Parameters<typeof shipWorld>[1] = {}) => {
      const world = shipWorld([], {
        deciding: decidingModule(
          () => ({ action: "ship", kind: "update", jobs: [jobOn("publish mobile")] }),
          { live: () => Promise.resolve(false) },
        ),
        decided: ["mobile"],
        ...overrides,
      });
      const id = world.host.leave({
        ref: "mobile@0.1.0",
        destination: "store/preview",
        details: details({ unit: "mobile", provider: "store", via: "local" }),
      });
      return { ...world, status: () => world.host.records.get(id)?.status };
    };
    const QUESTION = "Is mobile@0.1.0 still shipping, such as in another terminal?";

    it("when the person says it still ships, then its record stays open and nothing ships beside it", async () => {
      // given
      const { context, prompter, shell, status, output } = open();
      prompter.answer("running");

      // when
      await shipTo(context, "preview", {});

      // then
      expect(prompter.asked).toEqual([QUESTION]);
      expect(prompter.initials[QUESTION]).toBe("running");
      expect(status()).toBe("in-progress");
      expect(output.text).not.toContain("failed");
      expect(shell.calls).toEqual([]);
    });

    it("when the person says it does not, then it closes as failed and ships again", async () => {
      // given
      const { context, prompter, shell, status } = open();
      prompter.answer("failed", true);

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("failed");
      expect(shell.calls).not.toEqual([]);
    });

    it("when nobody can be asked, then it stops and ships nothing", async () => {
      // given
      const { context, shell, status, output } = open({ yes: true, interactive: false });

      // when
      const ok = await shipTo(context, "preview", {});

      // then
      expect(ok).toBe(false);
      expect(status()).toBe("in-progress");
      expect(output.text).toContain("and store does not have it.");
      expect(shell.calls).toEqual([]);
    });
  });

  it("given an upload that waits for approval on a platform that cannot list what it holds, when shipping again, then its record stays open, says what to do, and nothing ships over it", async () => {
    // given
    const { context, host, output, shell } = shipWorld([], {
      yes: true,
      deciding: decidingModule(
        () => ({ action: "ship", kind: "publish", jobs: [jobOn("stage sdk")] }),
        { progress: () => Promise.resolve("unknown") },
      ),
      decided: ["sdk"],
    });
    const id = host.leave({
      ref: "sdk@0.1.0",
      destination: "store/preview",
      details: details({ unit: "sdk", provider: "store", awaits: "approve it on the store" }),
      at: "2026-10-12T08:00:00Z",
    });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(host.records.get(id)?.status).toBe("in-progress");
    expect(output.lines).toContain("  ○ sdk@0.1.0 waits for you: approve it on the store  1h ago");
    expect(output.lines).toContain("  · sdk@0.1.0  not out yet");
    expect(shell.calls).toEqual([]);
  });

  it("given the platform holds an upload that waits for approval, when shipping again, then it counts as done and never asks if it was refused", async () => {
    // given
    const { context, host, output, prompter } = shipWorld([], {
      deciding: decidingModule(() => ({ action: "none", status: "staged" }), {
        progress: () => Promise.resolve("running"),
      }),
      decided: ["sdk"],
    });
    const id = host.leave({
      ref: "sdk@0.1.0",
      destination: "store/preview",
      details: details({ unit: "sdk", provider: "store", awaits: "approve it on the store" }),
    });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(host.records.get(id)?.status).toBe("in-progress");
    expect(output.lines).toContain(
      "  ✓ sdk@0.1.0 is uploaded: approve it on the store  10 min ago",
    );
    expect(prompter.asked).toEqual([]);
  });

  it("given several uploads that wait for approval, when shipping again, then their platforms are asked at once and each is said in order", async () => {
    // given
    let asking = 0;
    let most = 0;
    const { context, host, output } = shipWorld([], {
      deciding: decidingModule(() => ({ action: "none", status: "staged" }), {
        progress: async () => {
          most = Math.max(most, ++asking);
          await new Promise((done) => setTimeout(done, 5));
          asking -= 1;
          return "running";
        },
      }),
      decided: ["sdk", "kit"],
    });
    for (const unit of ["sdk", "kit"]) {
      host.leave({
        ref: `${unit}@0.1.0`,
        destination: "store/preview",
        details: details({ unit, provider: "store", awaits: "approve it on the store" }),
      });
    }

    // when
    await shipTo(context, "preview", {});

    // then
    expect(most).toBe(2);
    const said = output.lines.filter((line) => line.includes("is uploaded"));
    expect(said).toEqual([
      "  ✓ sdk@0.1.0 is uploaded: approve it on the store  10 min ago",
      "  ✓ kit@0.1.0 is uploaded: approve it on the store  10 min ago",
    ]);
  });

  describe("given an upload that waits for approval, which its platform is sure it no longer holds", () => {
    const AWAITS = "approve it on the store";
    const gone = (
      at: string,
      {
        via = "local",
        ...rest
      }: Partial<RecordDetails> & Pick<Partial<SavedDeploy>, "logUrl"> = {},
    ) => {
      const { logUrl, ...overrides } = rest;
      const world = shipWorld([], {
        yes: true,
        deciding: decidingModule(
          () => ({
            action: "ship",
            kind: "publish",
            jobs: [{ ...jobOn("stage sdk"), record: true, awaitsApproval: AWAITS }],
          }),
          { progress: () => Promise.resolve("absent") },
        ),
        decided: ["sdk"],
      });
      const id = world.host.leave({
        ref: "sdk@0.1.0",
        destination: "store/preview",
        details: details({ unit: "sdk", provider: "store", via, awaits: AWAITS, ...overrides }),
        at,
        ...(logUrl ? { logUrl } : {}),
      });
      const staged = () => world.shell.calls.some(({ args }) => args.join(" ") === "stage sdk");
      return { ...world, status: () => world.host.records.get(id)?.status, staged };
    };

    it("when shipping again later, then it was refused: the record closes as failed and the same version ships again, unasked", async () => {
      // given
      const { context, output, prompter, status, staged } = gone("2026-10-12T08:00:00Z");

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("failed");
      expect(output.lines).toContain(
        "  ✗ sdk@0.1.0 is gone from store: refused, or never uploaded. The same version is offered again.",
      );
      expect(staged()).toBe(true);
      expect(prompter.asked).toEqual([]);
    });

    it("when shipping again within minutes of its record, then it still waits: its upload may be under way", async () => {
      // given
      const { context, output, status, staged } = gone("2026-10-12T08:58:00Z");

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("in-progress");
      expect(output.lines).toContain(`  ○ sdk@0.1.0 waits for you: ${AWAITS}  2 min ago`);
      expect(staged()).toBe(false);
    });

    it("when its CI run is still going, then it is still shipping and nothing ships beside it", async () => {
      // given
      const { context, ci, status, staged } = gone("2026-10-12T08:00:00Z", {
        via: "ci",
        logUrl: RUN,
      });
      ci.seed({ outcomes: { "run-7": "running" } });

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("in-progress");
      expect(staged()).toBe(false);
    });

    it("when its CI run failed, then the record closes as failed and the same version ships again", async () => {
      // given
      const { context, ci, status, staged } = gone("2026-10-12T08:58:00Z", {
        via: "ci",
        logUrl: RUN,
      });
      ci.seed({ outcomes: { "run-7": "failed" } });

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("failed");
      expect(staged()).toBe(true);
    });

    it("when its CI run succeeded minutes ago, then it was refused since: the record closes as failed", async () => {
      // given
      const { context, status } = gone("2026-10-12T08:58:00Z", { via: "ci", logUrl: RUN });

      // when
      await shipTo(context, "preview", {});

      // then
      expect(status()).toBe("failed");
    });
  });

  it("given a unit with two uploads left in progress, when shipping again, then both are settled, not only the latest", async () => {
    // given
    const { context, host } = shipWorld([], {
      yes: true,
      deciding: decidingModule(() => ({ action: "none", status: "staged" }), {
        progress: () => Promise.resolve("deployed"),
      }),
      decided: ["sdk"],
    });
    const record = (version: string) =>
      host.leave({
        ref: `sdk@${version}`,
        destination: "store/preview",
        details: details({ unit: "sdk", version, provider: "store", awaits: "approve it" }),
      });
    const older = record("0.1.0");
    const newer = record("0.1.1");

    // when
    await shipTo(context, "preview", {});

    // then
    expect(host.records.get(older)?.status).toBe("success");
    expect(host.records.get(newer)?.status).toBe("success");
  });

  it("given an upload that has waited more than a week, when shipping again, then its line is flagged", async () => {
    // given
    const { context, host, output } = shipWorld([], {
      yes: true,
      deciding: decidingModule(() => ({ action: "none", status: "staged" }), {
        progress: () => Promise.resolve("running"),
      }),
      decided: ["sdk"],
    });
    host.leave({
      ref: "sdk@0.1.0",
      destination: "store/preview",
      details: details({ unit: "sdk", provider: "store", awaits: "approve it on the store" }),
      at: "2026-10-04T09:00:00Z",
    });

    // when
    await shipTo(context, "preview", {});

    // then
    expect(output.lines).toContain("  ! sdk@0.1.0 is uploaded: approve it on the store  8d ago");
  });

  it("given a job a person still approves, when this machine ran it, then its record stays in progress", async () => {
    // given
    const { context, host } = shipWorld([], {
      yes: true,
      deciding: decidingModule(() => ({
        action: "ship",
        kind: "publish",
        jobs: [{ ...jobOn("stage sdk"), record: true, awaitsApproval: "approve sdk" }],
      })),
      decided: ["sdk"],
    });

    // when
    await shipTo(context, "preview", {});

    // then
    expect([...host.records.values()]).toMatchObject([
      { status: "in-progress", details: { awaits: "approve sdk" } },
    ]);
  });
});
