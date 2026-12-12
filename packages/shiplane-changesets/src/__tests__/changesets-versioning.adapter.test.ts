import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Shell } from "shiplane/plugin";
import { RecordingShell } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import type { ChangesetsOptions } from "../changesets-versioning.adapter";
import { catalog } from "../catalog";
import { changesetsVersioning } from "../changesets-versioning.adapter";

let root: string | undefined;
afterEach(() => root && fs.rmSync(root, { recursive: true, force: true }));

const setUp = (options: ChangesetsOptions = {}) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "release-changesets-"));
  fs.mkdirSync(path.join(root, ".changeset"));
  const shell = new RecordingShell().seed("gh auth token", { stdout: "gho_signed_in\n" });
  return { shell, port: changesetsVersioning(options).create({ root, shell }) };
};

/** The commands run to version the release, as typed in a terminal. */
const attached = (shell: RecordingShell) =>
  shell.calls
    .filter(({ command }) => command !== "gh")
    .map(({ command, args }) => [command, ...args].join(" "));

const STEPS = [
  ["pnpm", "docs:pin"],
  ["pnpm", "data:refresh"],
  ["pnpm", "exec", "changeset", "version"],
];

const versionCall = (shell: RecordingShell) =>
  shell.calls.find(({ args }) => args.includes("version"));

describe("changesets versioning a release", () => {
  it("given no GITHUB_TOKEN and gh signed in, when versions are applied, then changesets gets gh's token", async () => {
    const { shell, port } = setUp();

    await port.apply([], []);

    expect(versionCall(shell)?.env).toEqual({ GITHUB_TOKEN: "gho_signed_in" });
  });

  it("given GITHUB_TOKEN already set, when versions are applied, then it is left as it is", async () => {
    const { shell, port } = setUp();
    shell.seedEnv({ GITHUB_TOKEN: "ghp_own" });

    await port.apply([], []);

    expect(versionCall(shell)?.env).toBeUndefined();
    expect(shell.calls.some(({ command }) => command === "gh")).toBe(false);
  });
});

describe("changesets versioning with several version commands", () => {
  it("given a list of commands, when versions are applied, then each runs in order with gh's token", async () => {
    const { shell, port } = setUp({ version: STEPS });

    await port.apply([], []);

    expect(attached(shell)).toEqual([
      "pnpm docs:pin",
      "pnpm data:refresh",
      "pnpm exec changeset version",
    ]);
    const steps = shell.calls.filter(({ command }) => command !== "gh");
    expect(steps.map(({ env }) => env)).toEqual(
      STEPS.map(() => ({ GITHUB_TOKEN: "gho_signed_in" })),
    );
  });

  it("given the second command fails, when versions are applied, then the rest never runs and the error names the step", async () => {
    const { shell, port } = setUp({ version: STEPS });
    shell.seed("pnpm data:refresh", { status: 1 });

    await expect(port.apply([], [])).rejects.toThrow(
      "version step 2 of 3 (pnpm data:refresh) exited with 1",
    );
    expect(attached(shell)).toEqual(["pnpm docs:pin", "pnpm data:refresh"]);
  });

  it("given one command, when it fails, then the error names it as before", async () => {
    const { shell, port } = setUp({ version: ["pnpm", "-s", "changeset:version"] });
    shell.seed("pnpm -s changeset:version", { status: 2 });

    await expect(port.apply([], [])).rejects.toThrow(/^pnpm -s changeset:version exited with 2$/);
  });

  it("given no version option, when versions are applied, then changeset version runs alone", async () => {
    const { shell, port } = setUp();

    await port.apply([], []);

    expect(attached(shell)).toEqual(["pnpm exec changeset version"]);
  });

  it("given shiplane.yml, when version is one command, a list of commands or an empty list, then only the first two are accepted", () => {
    const options = catalog.find(({ name }) => name === "changesets")?.options;

    expect(options?.safeParse({ version: ["pnpm", "-s", "changeset:version"] }).success).toBe(true);
    expect(options?.safeParse({ version: STEPS }).success).toBe(true);
    expect(options?.safeParse({ version: [] }).success).toBe(false);
    expect(options?.safeParse({ version: [[]] }).success).toBe(false);
  });
});

describe("changesets versioning planning a release", () => {
  /** A changeset status that writes each call's own release, then exits a moment later. */
  const statusShell = (): Shell => {
    let calls = 0;
    return {
      env: () => undefined,
      attach: () => Promise.resolve(0),
      capture: async (_command, args) => {
        calls += 1;
        const name = `call-${String(calls)}`;
        const output = args.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
        const release = { name, type: "patch", oldVersion: "1.0.0", newVersion: "1.0.1" };
        fs.writeFileSync(
          output ?? "",
          JSON.stringify({ changesets: [], releases: [{ ...release, changesets: [] }] }),
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
        return { status: 0, stdout: "", stderr: "" };
      },
    };
  };

  it("given two release PR groups planned at once, when changeset status answers each, then each gets its own plan", async () => {
    setUp();
    fs.writeFileSync(
      path.join(root ?? "", ".changeset/fix.md"),
      '---\n"kit": patch\n---\n\nFix.\n',
    );
    const shared = changesetsVersioning().create({ root: root ?? "", shell: statusShell() });

    const plans = await Promise.all([shared.plan([], []), shared.plan([], [])]);

    expect(plans.map(({ releases }) => releases.map(({ name }) => name))).toEqual([
      ["call-1"],
      ["call-2"],
    ]);
  });

  it("given changeset status fails, when the release is planned, then the error names the command that failed", async () => {
    const { shell, port } = setUp();
    fs.writeFileSync(
      path.join(root ?? "", ".changeset/fix.md"),
      '---\n"kit": patch\n---\n\nFix.\n',
    );
    shell.seed("pnpm exec changeset status", { status: 1, stderr: "no workspace" });

    await expect(port.plan([], [])).rejects.toThrow(/pnpm exec changeset status .*exited with 1/);
  });
});

describe("changesets versioning's fixed groups", () => {
  const writeJson = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(path.join(root ?? "", file)), { recursive: true });
    fs.writeFileSync(path.join(root ?? "", file), JSON.stringify(value));
  };
  const workspace = (fixed: string[][]) => {
    const made = setUp();
    writeJson("package.json", { name: "acme", private: true });
    fs.writeFileSync(path.join(root ?? "", "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
    ["kit", "kit-git", "app"].forEach((name) =>
      writeJson(`packages/${name}/package.json`, {
        name: name === "kit" ? "kit" : `@kit/${name.replace("kit-", "")}`,
        version: "1.0.0",
      }),
    );
    writeJson(".changeset/config.json", { fixed });
    return made;
  };

  it("given a fixed group with a pattern, when read, then it names each package the pattern matches", async () => {
    const { port } = workspace([["kit", "@kit/*"]]);

    const groups = (await port.fixedGroups?.()) ?? [];

    expect(groups.map((group) => [...group].sort())).toEqual([["@kit/app", "@kit/git", "kit"]]);
  });

  it("given no changesets config, when read, then nothing is fixed", async () => {
    const { port } = setUp();

    await expect(port.fixedGroups?.()).resolves.toEqual([]);
  });
});
