import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { setUp } from "../setup";

const workspace = async () => {
  const repo = await mkdtemp(path.join(tmpdir(), "maturity-setup-"));
  await writeFile(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  for (const [dir, name] of [
    ["other", "@acme/other"],
    ["my-lib", "my-lib"],
  ] as const) {
    await mkdir(path.join(repo, "packages", dir), { recursive: true });
    await writeFile(
      path.join(repo, "packages", dir, "package.json"),
      JSON.stringify({ name, version: "0.2.0" }),
    );
  }
  return repo;
};

describe("setting up the maturity game", () => {
  it("given a workspace with no config, when set up, then the table links each package to a badge that exists", async () => {
    const repo = await workspace();

    const { created, table } = await setUp(repo);

    expect(created).toBe(true);
    expect(table).toBe(
      [
        "| Library | Maturity |",
        "| --- | --- |",
        "| [`@acme/other`](./packages/other) | [![@acme/other maturity](./.maturity-score/acme-other.svg)](./.maturity-score/README.md) |",
        "| [`my-lib`](./packages/my-lib) | [![my-lib maturity](./.maturity-score/my-lib.svg)](./.maturity-score/README.md) |",
      ].join("\n"),
    );
    const linked = [...table.matchAll(/\((\.\/[^)]+)\)/g)].map(([, file = ""]) => file);
    expect(linked.filter((file) => !existsSync(path.join(repo, file)))).toEqual([]);
  });

  it("given a config of one's own, when set up, then it is played and left as it was", async () => {
    const repo = await workspace();
    const own = `export default {
  subjects: async () => [{ id: "api", names: ["api"] }],
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Out", icon: "🐣", quests: { Docs: { check: async () => ({ met: true, evidence: "ok" }) } } },
  ],
  folder: "scores",
};
`;
    await writeFile(path.join(repo, "maturity-score.config.mjs"), own);

    const { created, table } = await setUp(repo);

    expect(created).toBe(false);
    expect(table).toContain("| `api` | [![api maturity](./scores/api.svg)](./scores/README.md) |");
    expect(await readFile(path.join(repo, "maturity-score.config.mjs"), "utf8")).toBe(own);
    expect(existsSync(path.join(repo, "maturity-score.config.ts"))).toBe(false);
  });
});
