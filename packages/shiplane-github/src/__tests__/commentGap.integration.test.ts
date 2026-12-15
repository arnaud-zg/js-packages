import type { Shell } from "shiplane/plugin";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { githubHost } from "../github-code-host.adapter";

const SPAWN_MS = 400;

const slowShell = () => {
  const started: number[] = [];
  const shell: Shell = {
    capture: () => {
      started.push(Date.now());
      return new Promise((resolve) =>
        setTimeout(() => resolve({ status: 0, stdout: "{}", stderr: "" }), SPAWN_MS),
      );
    },
    attach: () => Promise.resolve(0),
    env: () => undefined,
  };
  return { shell, started };
};

describe("posting comments a second apart", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("given a post that takes time to send, when the next comment is posted, then it starts one second after the previous one started", async () => {
    const { shell, started } = slowShell();
    const host = githubHost("/repo", shell);
    const issue = { repository: "acme/app", number: 1 };

    const posts = (async () => {
      await host.comment(issue, "one");
      await host.comment(issue, "two");
    })();
    await vi.advanceTimersByTimeAsync(5000);
    await posts;

    expect(started.map((at) => at - (started[0] ?? 0))).toEqual([0, 1000]);
  });

  it("given two pull requests' comments to keep up to date, when both are written, then the second starts one second after the first", async () => {
    const writes: number[] = [];
    const shell: Shell = {
      capture: (_command, args) => {
        if (args.includes("-X")) writes.push(Date.now());
        return Promise.resolve({ status: 0, stdout: "", stderr: "" });
      },
      attach: () => Promise.resolve(0),
      env: () => undefined,
    };
    const host = githubHost("/repo", shell);
    const on = (number: number) => ({ number, url: `https://github.com/acme/app/pull/${number}` });

    const edits = (async () => {
      await host.upsertComment({ on: on(1), marker: "<!-- m -->", body: "one" });
      await host.upsertComment({ on: on(2), marker: "<!-- m -->", body: "two" });
    })();
    await vi.advanceTimersByTimeAsync(5000);
    await edits;

    expect(writes.map((at) => at - (writes[0] ?? 0))).toEqual([0, 1000]);
  });
});
