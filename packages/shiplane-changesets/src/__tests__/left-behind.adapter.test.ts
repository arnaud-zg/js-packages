import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Shell } from "shiplane/plugin";
import { afterEach, describe, expect, it } from "vitest";

import { changesetsVersioning } from "../changesets-versioning.adapter";

// The real changesets CLI, as what it does with a package left behind is what this relies on.
const CHANGESET = fileURLToPath(
  new URL("../../../../node_modules/@changesets/cli/bin.js", import.meta.url),
);

let root = "";
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const CONFIG = `{
  "changelog": false,
  "baseBranch": "main",
  "fixed": [["tool", "@tool/*"]],
  "format": false
}
`;

/** score is released; tool uses it, and always releases with its plugin @tool/git. */
const setUp = () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "left-behind-"));
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  write("package.json", JSON.stringify({ name: "acme", private: true }));
  write("pnpm-workspace.yaml", "packages:\n  - packages/*\n");
  write("pnpm-lock.yaml", "");
  write(".changeset/config.json", CONFIG);
  write(".changeset/decide.md", '---\n"score": minor\n---\n\nDecides.\n');
  const pkg = (folder: string, name: string, more: object = {}) =>
    write(`packages/${folder}/package.json`, JSON.stringify({ name, version: "0.2.0", ...more }));
  pkg("score", "score");
  pkg("tool", "tool", { dependencies: { score: "workspace:*" } });
  pkg("tool-git", "@tool/git", { peerDependencies: { tool: "workspace:*" } });
  const git = (...args: string[]) => spawnSync("git", args, { cwd: root });
  git("init", "-b", "main");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "--no-verify", "-m", "init");

  const run = (args: readonly string[]) =>
    spawnSync(process.execPath, [CHANGESET, ...args.slice(2)], { cwd: root, encoding: "utf8" });
  const shell: Shell = {
    env: () => "token",
    capture: (_command, args) => {
      const { status, stdout, stderr } = run(args);
      return Promise.resolve({ status: status ?? 1, stdout, stderr });
    },
    attach: (_command, args) => Promise.resolve(run(args).status ?? 1),
  };
  return changesetsVersioning().create({ root, shell });
};

const config = () => fs.readFileSync(path.join(root, ".changeset/config.json"), "utf8");
const versionOf = (folder: string) =>
  (
    JSON.parse(fs.readFileSync(path.join(root, `packages/${folder}/package.json`), "utf8")) as {
      version: string;
    }
  ).version;

describe("releasing a package without those that use it", () => {
  it("given tool and its plugin left behind, when score's release is planned, then only score moves and the config is back byte for byte", async () => {
    const port = setUp();
    const moving = async (behind?: string[]) =>
      (await port.plan([], [], undefined, behind)).releases
        .filter(({ type }) => type !== "none")
        .map(({ name }) => name)
        .sort();

    expect(await moving()).toEqual(["@tool/git", "score", "tool"]);
    expect(await moving(["tool", "@tool/git"])).toEqual(["score"]);
    expect(config()).toBe(CONFIG);
  });

  it("given tool and its plugin left behind, when versions are applied, then only score gets a new one and the config is back byte for byte", async () => {
    const port = setUp();

    await port.apply([], [], undefined, ["tool", "@tool/git"]);

    expect(["score", "tool", "tool-git"].map(versionOf)).toEqual(["0.3.0", "0.2.0", "0.2.0"]);
    expect(config()).toBe(CONFIG);
  });

  it("given a package left behind with a change of its own, when versions are applied, then its change still waits", async () => {
    const port = setUp();
    const waiting = path.join(root, ".changeset/tool.md");
    fs.writeFileSync(waiting, '---\n"tool": minor\n---\n\nA new tool.\n');

    await port.apply([], [], undefined, ["tool", "@tool/git"]);

    expect(["score", "tool", "tool-git"].map(versionOf)).toEqual(["0.3.0", "0.2.0", "0.2.0"]);
    expect(fs.existsSync(waiting)).toBe(true);
  });
});
