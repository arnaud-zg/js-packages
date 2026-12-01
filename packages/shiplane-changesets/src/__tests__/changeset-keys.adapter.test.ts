import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PlannedChangeset, Shell } from "shiplane/plugin";
import { systemShell } from "shiplane/testing";
import { afterEach, describe, expect, it } from "vitest";

import { changesetsVersioning } from "../changesets-versioning.adapter";

const CHANGESET = path.resolve(import.meta.dirname, "../../../../node_modules/.bin/changeset");

let root = "";
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });

/** A shell running real git and the real changesets CLI in the repository under test. */
const shell: Shell = {
  ...systemShell,
  env: (name) => (name === "GITHUB_TOKEN" ? "token" : undefined),
  capture: (command, args, options) =>
    command === "pnpm"
      ? systemShell.capture(CHANGESET, args.slice(2), options)
      : systemShell.capture(command, args, options),
  attach: (command, args, options) =>
    systemShell.capture(CHANGESET, args.slice(2), options).then(({ status }) => status),
};

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};

const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

const manifest = (name: string, version: string) =>
  `${JSON.stringify({ name, version, private: true }, null, 2)}\n`;

const versionOf = (folder: string) =>
  (JSON.parse(read(`packages/${folder}/package.json`)) as { version: string }).version;

/** `web`, unscoped so its key can go unquoted, and `@acme/api`, each at its release. */
const setUp = () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "changeset-keys-"));
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  write("pnpm-workspace.yaml", "packages:\n  - packages/*\n");
  write("package.json", JSON.stringify({ name: "repo", private: true }));
  write(
    ".changeset/config.json",
    JSON.stringify({
      changelog: "@changesets/cli/changelog",
      commit: false,
      baseBranch: "main",
      privatePackages: { version: true, tag: false },
    }),
  );
  write("packages/web/package.json", manifest("web", "1.0.0"));
  write("packages/api/package.json", manifest("@acme/api", "2.0.0"));
  git("add", "-A");
  git("commit", "-qm", "chore(release): every package");
  return changesetsVersioning().create({ root, shell });
};

const both = (web: string, api: string) =>
  write(".changeset/both.md", `---\n${web}\n${api}\n---\n\nThe both change.\n`);

const waiting = (releases: PlannedChangeset["releases"]): PlannedChangeset => ({
  id: "both",
  summary: "The both change.",
  releases,
});

describe("Feature: changesets whose package names are not quoted", () => {
  it("given web held and its line unquoted, when the release is applied, then api ships and web's line stays on disk", async () => {
    const port = setUp();
    both("web: minor", "'@acme/api': patch");

    await port.apply([], [waiting([{ name: "web", type: "minor" }])]);

    expect(versionOf("api")).toBe("2.0.1");
    expect(versionOf("web")).toBe("1.0.0");
    expect(read(".changeset/both.md")).toMatch(/web": minor/);
  });

  it("given api held and web's line unquoted, when the release is applied, then web ships and api's line stays on disk", async () => {
    const port = setUp();
    both("web: minor", "'@acme/api': patch");

    await port.apply([], [waiting([{ name: "@acme/api", type: "patch" }])]);

    expect(versionOf("web")).toBe("1.1.0");
    expect(versionOf("api")).toBe("2.0.0");
    expect(read(".changeset/both.md")).toContain('"@acme/api": patch');
  });

  it("given web held, when only planned, then the changeset reads as it did", async () => {
    const port = setUp();
    both("web: minor", "'@acme/api': patch");
    const before = read(".changeset/both.md");

    const plan = await port.plan([], [waiting([{ name: "web", type: "minor" }])]);

    expect(plan.releases.map(({ name, newVersion }) => [name, newVersion])).toEqual([
      ["@acme/api", "2.0.1"],
    ]);
    expect(read(".changeset/both.md")).toBe(before);
  });

  it("given an unquoted major, when planned with a patch ceiling, then it moves by a patch", async () => {
    const port = setUp();
    write(".changeset/one.md", "---\nweb: major\n---\n\nThe one change.\n");

    const plan = await port.plan([], [], "patch");

    expect(plan.releases.map(({ name, newVersion }) => [name, newVersion])).toEqual([
      ["web", "1.0.1"],
    ]);
  });
});
