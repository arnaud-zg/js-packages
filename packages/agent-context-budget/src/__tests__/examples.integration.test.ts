import path from "node:path";
import { describe, expect, it } from "vitest";

import { scoreFile, similarPairs } from "../../examples/score-a-file";

const config = path.resolve(import.meta.dirname, "../../examples/agent-context-budget.config.json");

describe("the examples the docs show", () => {
  it("given examples/agent-context-budget.config.json, when a short file is scored, then it is good under the 4000-token root budget", () => {
    const score = scoreFile(config, "# My CLAUDE.md\n\nRun `pnpm test` before you commit.\n");

    expect(score.threshold).toBe(4000);
    expect(score.health).toBe("good");
    expect(score.tokens).toBeGreaterThan(0);
  });

  it("given examples/score-a-file, when two files repeat the same text, then they are flagged as a pair", () => {
    const text =
      "Run the tests before every commit, and keep each package small and focused. ".repeat(20);

    const pairs = similarPairs([
      { path: "a.md", content: text },
      { path: "b.md", content: text },
    ]);

    expect(pairs.map((pair) => pair.flag)).toEqual(["duplication"]);
  });
});
