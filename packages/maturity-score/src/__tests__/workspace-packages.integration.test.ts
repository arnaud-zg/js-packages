import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { workspacePackages } from "../adapters/subjects/workspace-packages.source";

let repo: string;
const pkg = async (dir: string, name: string, version: string) => {
  await mkdir(path.join(repo, dir), { recursive: true });
  await writeFile(
    path.join(repo, dir, "package.json"),
    JSON.stringify({ name, version, private: true }),
  );
};

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "maturity-ws-"));
  await writeFile(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  await pkg("packages/shiplane-npm", "@shiplane/npm", "0.5.2");
  await pkg("packages/shiplane", "shiplane", "0.5.2");
  await pkg("packages/shiplane-integration", "@shiplane/integration", "0.0.0");
  await pkg("packages/tidy", "tidy", "0.1.0");
});

describe("finding what to score in a workspace", () => {
  it("scores every package, private ones too, each on its own", async () => {
    const subjects = await workspacePackages()({ cwd: repo });

    expect(subjects.map((subject) => subject.id).sort()).toEqual([
      "@shiplane/integration",
      "@shiplane/npm",
      "shiplane",
      "tidy",
    ]);
  });

  it("given a family, then its packages are one subject led by its first name", async () => {
    const subjects = await workspacePackages({
      families: { shiplane: ["shiplane", "@shiplane/*"] },
      ignore: ["@shiplane/integration"],
    })({ cwd: repo });

    expect(subjects.find((subject) => subject.id === "shiplane")).toEqual({
      id: "shiplane",
      names: ["shiplane", "@shiplane/npm"],
      version: "0.5.2",
      dirs: ["packages/shiplane", "packages/shiplane-npm"],
    });
    expect(subjects.map((subject) => subject.id).sort()).toEqual(["shiplane", "tidy"]);
  });

  it("given no pnpm workspace, then it reads package.json workspaces", async () => {
    await writeFile(path.join(repo, "pnpm-workspace.yaml"), "");
    await writeFile(
      path.join(repo, "package.json"),
      JSON.stringify({ workspaces: ["packages/tidy"] }),
    );

    expect((await workspacePackages()({ cwd: repo })).map((subject) => subject.id)).toEqual([
      "tidy",
    ]);
  });
});
