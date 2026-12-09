import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { onCall } from "../../examples/on-call.quest";
import { playIn } from "../main";
import { fakeContext, questContract, sampleSubject } from "../testing/public";

const example = path.resolve(import.meta.dirname, "../../examples/maturity-score.config.ts");

const workspace = async () => {
  const repo = await mkdtemp(path.join(tmpdir(), "maturity-example-"));
  await writeFile(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  for (const [name, version] of [
    ["my-lib", "0.2.0"],
    ["other-lib", "0.1.0"],
  ]) {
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

describe("the tutorial's config, played on a workspace of two packages", () => {
  it("hatches the listed package and leaves the other an egg", async () => {
    const board = await playIn(await workspace(), { now: new Date("2026-12-08T12:00:00Z") });

    expect(
      board.rows.map((row) => [row.id, row.standing.reached.name, row.standing.next?.quest]),
    ).toEqual([
      ["my-lib", "Hatchling", "Grown up"],
      ["other-lib", "Egg", "Well explained"],
    ]);
  });
});

questContract("the how-to's onCall quest", () => onCall({ team: "core" }), {
  subject: sampleSubject(),
  context: fakeContext({ fetch: { "https://pager.example/core/": {} } }),
});
