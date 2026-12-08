import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { changelog } from "../changelog.quest";

let repo: string;
const subject = sampleSubject({ id: "tidy", names: ["tidy"], dirs: ["packages/tidy"] });
const tags = (...lines: string[]) => ({ "git tag --list tidy@*": lines.join("\n") });
const world = (lines: string[], now = "2026-12-08T12:00:00Z") =>
  fakeContext({ cwd: repo, now: new Date(now), run: tags(...lines) });
const calmApi = () => changelog();

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "maturity-changesets-"));
  await mkdir(path.join(repo, "packages/tidy"), { recursive: true });
  await writeFile(
    path.join(repo, "packages/tidy/CHANGELOG.md"),
    "# tidy\n\n## 0.3.0\n\n### Minor Changes\n\n- abc1234: Breaking: renames `run` to `play`.\n\n## 0.2.0\n\n### Minor Changes\n\n- def5678: Adds `--json`.\n",
  );
});

const OLD = "2026-09-02T10:00:00+02:00 tidy@0.1.0";

describe("Calm API, read from release tags and the CHANGELOG", () => {
  it("given 3 releases in 3 months, none breaking, then it is met", async () => {
    const answer = await calmApi().check(
      subject,
      world([
        OLD,
        "2026-10-01T10:00:00Z tidy@0.1.1",
        "2026-11-01T10:00:00Z tidy@0.2.0",
        "2026-11-14T10:00:00Z tidy@0.2.1",
      ]),
    );

    expect(answer).toEqual({ met: true, evidence: "3 releases in 3 months, none breaking" });
  });

  it("given a package out for 5 weeks, then it says the day it will have been out 3 months", async () => {
    const answer = await calmApi().check(subject, world(["2026-10-31T10:00:00Z tidy@0.1.0"]));

    expect(answer).toEqual({ met: false, evidence: "out for 3 months on 2027-01-31" });
  });

  it("given 2 releases in 3 months, then it asks for one more", async () => {
    const answer = await calmApi().check(
      subject,
      world([OLD, "2026-11-14T10:00:00Z tidy@0.1.1", "2026-11-30T10:00:00Z tidy@0.2.0"]),
    );

    expect(answer).toEqual({ met: false, evidence: "1 more release (2 in 3 months)" });
  });

  it("given a release whose entry starts Breaking:, then it is not calm until 3 months after it", async () => {
    const answer = await calmApi().check(
      subject,
      world([
        OLD,
        "2026-10-01T10:00:00Z tidy@0.1.1",
        "2026-11-01T10:00:00Z tidy@0.2.0",
        "2026-11-14T10:00:00Z tidy@0.3.0",
      ]),
    );

    expect(answer).toEqual({
      met: false,
      evidence: "breaking 0.3.0 on 2026-11-14: calm again on 2027-02-14",
    });
  });

  it("given no release yet, then the quest is the first release", async () => {
    expect(await calmApi().check(subject, world([]))).toEqual({
      met: false,
      evidence: "first release",
    });
  });

  it("given tags named after the folder, then it reads them with tagPrefix folder", async () => {
    const family = sampleSubject({ id: "kit", names: ["@kit/core"], dirs: ["packages/tidy"] });

    const answer = await changelog({ tagPrefix: "folder" }).check(family, world([]));

    expect(answer.evidence).toBe("first release");
  });
});

questContract("changelog", calmApi, { subject, context: fakeContext({ run: tags(OLD) }) });
