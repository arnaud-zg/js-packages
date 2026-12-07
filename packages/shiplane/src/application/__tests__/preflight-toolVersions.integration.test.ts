import { describe, expect, it } from "vitest";

import type { Requirement, ToolVersion } from "../../ports/delivery.port";
import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { staticHostingFake } from "../../adapters/static-hosting/__fakes__/static-hosting.fake";
import { toolReleasesFake } from "../../adapters/tool-releases/__fakes__/tool-releases.fake";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { webApp } from "../../modules/web-app/web-app.module";
import { testContext, testUnit } from "../../testing/releaseContext";
import { preflight } from "../requirements";
import { doctorTools } from "../toolVersions";

// Versions are read from a Fake shell and the newest releases from a Fake feed: nothing is installed,
// upgraded or fetched on this machine.

const tool = (name: string, minimum: string, extra: Partial<ToolVersion> = {}): ToolVersion => ({
  name,
  version: { command: name, args: ["--version"] },
  minimum,
  latest: { npm: `@acme/${name}` },
  upgrade: { default: { command: "brew", args: ["upgrade", name] } },
  install: { default: { command: "brew", args: ["install", name] } },
  ...extra,
});

const signedIn = (name: string, tools: ToolVersion[]): Requirement => ({
  label: name,
  check: { command: name, args: ["whoami"] },
  fix: { command: name, args: ["login"] },
  tools,
});

const HOSTCTL = tool("hostctl", "2.0.0");
const SITECTL = tool("sitectl", "1.0.0");

/** api on a server host running hostctl, web on a static host running sitectl. */
const world = (
  options: { yes?: boolean; latest?: Record<string, string | null>; ci?: boolean } = {},
) => {
  const releases = toolReleasesFake(
    options.latest ?? { "npm:@acme/hostctl": "2.1.0", "npm:@acme/sitectl": "1.0.0" },
  );
  const base = testContext({
    units: [
      testUnit("api", { module: "backend-service", options: { service: "api" } }),
      testUnit("web", { module: "web-app", options: { site: "web" } }),
    ],
    modules: [
      backendService({
        serverHosting: {
          ...serverHostingFake(),
          requirements: () => [signedIn("hostctl", [HOSTCTL])],
        },
      }),
      webApp({
        staticHosting: {
          ...staticHostingFake(),
          requirements: () => [signedIn("sitectl", [SITECTL])],
        },
      }),
    ],
    yes: options.yes,
    toolReleases: releases,
  });
  base.shell.seedOnce("hostctl --version", { stdout: "hostctl version 2.1.0 (2026-11-02)\n" });
  base.shell.seedOnce("sitectl --version", { stdout: " sitectl 1.0.0\n" });
  if (options.ci) base.shell.seedEnv({ CI: "true" });
  return { ...base, releases };
};

const BOTH = new Set(["api", "web"]);
const lines = (calls: { command: string; args: string[] }[]) =>
  calls.map(({ command, args }) => [command, ...args].join(" "));

describe("Feature: a tool older than its adapter supports blocks the release", () => {
  it("given hostctl below its minimum, when the person runs the offered upgrade, then it is checked again and the release goes on", async () => {
    const { context, prompter, shell } = world();
    shell.seedOnce("hostctl --version", { stdout: "hostctl version 1.9.0\n" });
    prompter.answer(true);

    expect(await preflight(context, BOTH)).toBe(true);

    expect(prompter.asked).toEqual(["Run brew upgrade hostctl now?"]);
    expect(lines(shell.calls)).toContain("brew upgrade hostctl");
    expect(lines(shell.calls).filter((line) => line === "hostctl --version")).toHaveLength(2);
  });

  it("given hostctl below its minimum and the upgrade declined, when the release preflights, then it stops before any sign-in, naming the versions and the command", async () => {
    const { context, prompter, shell, output } = world();
    shell.seedOnce("hostctl --version", { stdout: "hostctl version 1.9.0\n" });
    prompter.answer(false);

    expect(await preflight(context, BOTH)).toBe(false);

    expect(output.text).toContain("Tools too old: hostctl 1.9.0, needs 2.0.0");
    expect(output.text).toContain("brew upgrade hostctl");
    expect(lines(shell.calls)).not.toContain("hostctl whoami");
  });

  it("given --yes, when a tool is below its minimum, then nothing is upgraded and the release stops with the command", async () => {
    const { context, prompter, shell, output } = world({ yes: true });
    shell.seedOnce("hostctl --version", { stdout: "1.0.0\n" });

    expect(await preflight(context, BOTH)).toBe(false);

    expect(prompter.asked).toEqual([]);
    expect(lines(shell.calls)).not.toContain("brew upgrade hostctl");
    expect(output.text).toContain("brew upgrade hostctl");
  });

  it("given a tool that is not installed, when the release preflights, then it stops with the install command", async () => {
    const { context, shell, output } = world({ yes: true });
    shell.seedOnce("sitectl --version", { status: 127 });

    expect(await preflight(context, BOTH)).toBe(false);

    expect(output.text).toContain("sitectl not installed");
    expect(output.text).toContain("brew install sitectl");
  });
});

describe("Feature: newer releases are shown in one line, never blocking", () => {
  it("given two tools with newer releases, when the release preflights, then one line lists both with one command", async () => {
    const { context, output } = world({
      latest: { "npm:@acme/hostctl": "2.4.0", "npm:@acme/sitectl": "v1.3.0" },
    });

    expect(await preflight(context, BOTH)).toBe(true);

    const upgrades = output.lines.filter((line) => line.includes("Upgrades available"));
    expect(upgrades).toHaveLength(1);
    expect(upgrades[0]).toContain("hostctl 2.1.0 → 2.4.0, sitectl 1.0.0 → 1.3.0");
    expect(upgrades[0]).toContain("(brew upgrade hostctl sitectl)");
  });

  it("given every tool on its newest release, when the release preflights, then nothing is printed", async () => {
    const { context, output } = world({
      latest: { "npm:@acme/hostctl": "2.1.0", "npm:@acme/sitectl": "1.0.0" },
    });

    expect(await preflight(context, BOTH)).toBe(true);

    expect(output.lines).toEqual([]);
  });

  it("given the newest releases cannot be looked up in time, when the release preflights, then it goes on with a note", async () => {
    const { context, output } = world({ latest: {} });

    expect(await preflight(context, BOTH)).toBe(true);

    expect(output.text).toContain("newest versions not looked up");
    expect(output.text).not.toContain("Upgrades available");
  });

  it("given a CI runner, when the release preflights, then no newest release is looked up", async () => {
    const { context, releases, output } = world({ ci: true });

    expect(await preflight(context, BOTH)).toBe(true);

    expect(releases.asked).toEqual([]);
    expect(output.lines).toEqual([]);
  });

  it("given a version it cannot read, when the release preflights, then it goes on with a note", async () => {
    const { context, shell, output } = world();
    shell.seedOnce("hostctl --version", { stdout: "hostctl (development build)\n" });

    expect(await preflight(context, BOTH)).toBe(true);

    expect(output.text).toContain("hostctl version not read");
  });
});

describe("Feature: doctor shows each tool", () => {
  it("given one tool current, one upgradable and one too old, when doctor checks tools, then each has its own line and it fails", async () => {
    const { context, shell, output } = world({
      latest: { "npm:@acme/hostctl": "2.4.0", "npm:@acme/sitectl": "1.0.0" },
    });
    const old = tool("oldctl", "3.0.0", { latest: undefined });
    shell.seed("oldctl --version", { stdout: "oldctl 2.0.0\n" });
    const requirements = [signedIn("all", [HOSTCTL, SITECTL, old])];

    expect(await doctorTools({ ...context, root: "/repo" }, requirements)).toBe(false);

    const { text } = output;
    expect(text).toContain("↑ hostctl 2.1.0 → 2.4.0");
    expect(text).toContain("✓ sitectl 1.0.0");
    expect(text).toContain("✗ oldctl 2.0.0, needs 3.0.0");
  });
});
