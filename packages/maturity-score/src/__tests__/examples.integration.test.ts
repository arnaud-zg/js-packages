import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { onCall } from "../../examples/on-call.quest";
import { play } from "../application/play";
import { loadGame } from "../main";
import { fakeContext, fakeVersionControl, questContract, sampleSubject } from "../testing/public";

const example = path.resolve(import.meta.dirname, "../../examples/maturity-score.config.ts");

const workspace = async () => {
  const repo = await mkdtemp(path.join(tmpdir(), "maturity-example-"));
  await writeFile(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  for (const [name, version] of [
    ["my-lib", "0.2.0"],
    ["other-lib", "0.1.0"],
  ] as const) {
    await mkdir(path.join(repo, "packages", name), { recursive: true });
    await writeFile(
      path.join(repo, "packages", name, "package.json"),
      JSON.stringify({ name, version }),
    );
  }
  await writeFile(
    path.join(repo, "maturity-score.config.ts"),
    `export { default } from ${JSON.stringify(example)};\n`,
  );
  return repo;
};

describe("the example config, with a built-in, a plugin and a custom quest", () => {
  it("given my-lib listed, released last month and on call, when played, then it hatches and its next quest is 1.0.0", async () => {
    const cwd = await workspace();
    const context = fakeContext({
      cwd,
      versionControl: fakeVersionControl({
        tags: [{ name: "my-lib@0.2.0", date: new Date("2026-11-20T10:00:00Z") }],
      }),
      fetch: { "https://pager.example/core/my-lib": {} },
    });

    const board = await play(await loadGame(cwd), {
      context,
      save: { read: () => Promise.resolve(undefined), write: () => Promise.resolve() },
      write: () => Promise.resolve(),
    });

    expect(
      board.rows.map(({ id, standing }) => [
        id,
        standing.reached.name,
        standing.next?.quest,
        standing.next?.evidence,
      ]),
    ).toEqual([
      ["my-lib", "Hatchling", "Grown up", "release 1.0.0 (on 0.2.0)"],
      ["other-lib", "Egg", "Well explained", "your call: list it in maturity-score.config.ts"],
    ]);
  });
});

questContract("the example's onCall quest", () => onCall({ team: "core" }), {
  subject: sampleSubject(),
  context: fakeContext({ fetch: { "https://pager.example/core/": {} } }),
});
