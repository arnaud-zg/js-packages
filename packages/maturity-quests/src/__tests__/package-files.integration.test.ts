import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { saysWhereItRuns } from "../says-where-it-runs.quest";
import { worksFromReadme } from "../works-from-readme.quest";

let cwd: string;
const subject = sampleSubject({ dirs: ["packages/sample"] });
const put = async (file: string, content: string) => {
  const path = join(cwd, "packages/sample", file);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
};

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "maturity-quests-"));
});
afterEach(() => rm(cwd, { recursive: true, force: true }));

describe("Works from the README, read from the package's folder", () => {
  it("given a test that runs examples/, then it is met and names the test", async () => {
    await put("examples/start.ts", "export {};");
    await put("src/__tests__/examples.integration.test.ts", 'import "../../examples/start";');

    expect(await worksFromReadme().check(subject, fakeContext({ cwd }))).toEqual({
      met: true,
      evidence: "examples/ run by src/__tests__/examples.integration.test.ts",
    });
  });

  it("given examples/ that no test names, then it asks for the test", async () => {
    await put("examples/start.ts", "export {};");
    await put("src/__tests__/core.unit.test.ts", "export {};");

    expect(await worksFromReadme().check(subject, fakeContext({ cwd }))).toEqual({
      met: false,
      evidence: "add a test in packages/sample/src that runs examples/",
    });
  });

  it("given no examples/ folder, then it asks for one", async () => {
    await put("src/__tests__/examples.integration.test.ts", "examples");

    expect(await worksFromReadme().check(subject, fakeContext({ cwd }))).toEqual({
      met: false,
      evidence: "add an examples/ folder to packages/sample",
    });
  });
});

describe("Says where it runs, read from package.json", () => {
  it("given engines.node and peers, then it is met and lists both", async () => {
    await put(
      "package.json",
      JSON.stringify({ engines: { node: ">=22.12.0" }, peerDependencies: { vite: "^7" } }),
    );

    expect(await saysWhereItRuns().check(subject, fakeContext({ cwd }))).toEqual({
      met: true,
      evidence: "runs on node >=22.12.0, vite",
    });
  });

  it("given neither, then it says what to add", async () => {
    await put("package.json", JSON.stringify({ dependencies: { zod: "^4" } }));

    expect(await saysWhereItRuns().check(subject, fakeContext({ cwd }))).toEqual({
      met: false,
      evidence: "add engines.node or peerDependencies to its package.json",
    });
  });

  it("given a subject with no folder, then it is not met", async () => {
    const answer = await saysWhereItRuns().check(sampleSubject({ dirs: [] }), fakeContext({ cwd }));

    expect(answer).toEqual({ met: false, evidence: "no folder to look in" });
  });
});

questContract("worksFromReadme", () => worksFromReadme(), {
  subject: sampleSubject({ dirs: ["missing"] }),
  context: fakeContext({ cwd: tmpdir() }),
});
