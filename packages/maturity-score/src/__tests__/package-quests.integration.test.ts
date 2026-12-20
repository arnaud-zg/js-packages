import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { saysWhereItRuns } from "../adapters/quests/says-where-it-runs.quest";
import { worksFromReadme } from "../adapters/quests/works-from-readme.quest";
import { fakeContext, sampleSubject } from "../testing/public";

let cwd = "";
beforeEach(() => {
  cwd = mkdtempSync(path.join(os.tmpdir(), "maturity-score-package-"));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

const write = (file: string, text: string) => {
  const full = path.join(cwd, "packages/sample", file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
};

describe("a package works from its README", () => {
  const answer = () => worksFromReadme().check(sampleSubject(), fakeContext({ cwd }));

  it("given no examples, says to add them", async () => {
    expect(await answer()).toEqual({
      met: false,
      evidence: "add an examples/ folder to packages/sample",
    });
  });

  it("given examples no test runs, says to add the test", async () => {
    write("examples/basic.ts", "");
    write("src/index.test.ts", "");

    expect(await answer()).toEqual({
      met: false,
      evidence: "add a test in packages/sample/src that runs examples/",
    });
  });

  it.each(["examples.test.ts", "examples.test.mjs"])(
    "given %s that names the examples, is met",
    async (test) => {
      write("examples/basic.ts", "");
      write(`src/${test}`, 'import "../examples/basic";');

      expect(await answer()).toEqual({ met: true, evidence: `examples/ run by src/${test}` });
    },
  );
});

describe("a package says where it runs", () => {
  const answer = () => saysWhereItRuns().check(sampleSubject(), fakeContext({ cwd }));

  it("given neither engines nor peers, says what to add", async () => {
    write("package.json", "{}");

    expect(await answer()).toEqual({
      met: false,
      evidence: "add engines.node or peerDependencies to its package.json",
    });
  });

  it("given both, names them", async () => {
    write(
      "package.json",
      JSON.stringify({ engines: { node: ">=22" }, peerDependencies: { vitest: "*" } }),
    );

    expect(await answer()).toEqual({ met: true, evidence: "runs on node >=22, vitest" });
  });
});
