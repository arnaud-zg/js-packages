import { globSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import { gitHubActionsCiPipeline } from "@shiplane/github";
import { RecordingShell } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { REPOSITORY_ROOT } from "../examples";

// An environment's name is its repository's: nothing shiplane ships may know one. Whole files are
// read, comments and messages included, so no default, label or identifier brings one back. One line
// may: the path of a release that names none, which a person types before anything reaches users.
// The release path presets name theirs too, in one file: a config gets them only by asking.

const NAME = /preview|production/i;

const PRESETS = /\/domain\/releasePathPresets\.ts$/;

const TESTS = /__tests__|__fakes__|\.contract\.ts$|\/testing\//;

const STRAIGHT_TO_USERS =
  'export const STRAIGHT_TO_USERS: DeployFlow = { path: ["production"], users: "production" };';

const naming = (files: readonly string[]) =>
  files.flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, index) =>
        NAME.test(line) && line !== STRAIGHT_TO_USERS
          ? [`${relative(REPOSITORY_ROOT, file)}:${index + 1}: ${line.trim()}`]
          : [],
      ),
  );

const found = (pattern: string) => globSync(`${REPOSITORY_ROOT}/${pattern}`);

describe("what shiplane ships names no environment", () => {
  it("given every package's source, when it is read, then no line names one", () => {
    const files = found("packages/shiplane*/src/**/*.ts").filter(
      (file) => !TESTS.test(file) && !PRESETS.test(file),
    );

    expect(files.length).toBeGreaterThan(100);
    expect(naming(files)).toEqual([]);
  });

  // ship.yml is this repository's own, as any repository's: it lists the steps of its config.
  it("given the ship action, this repository's other workflows and the config's schema, when they are read, then no line names one", () => {
    const files = [
      ...found(".github/actions/**/*.yml"),
      ...found("packages/shiplane/.github/actions/**/*.yml"),
      ...found(".github/workflows/*.yml").filter((file) => !file.endsWith("/ship.yml")),
    ];
    // releasePath lists the presets; nothing else in the schema names a step.
    const schema = JSON.parse(
      readFileSync(`${REPOSITORY_ROOT}/packages/shiplane/shiplane.schema.json`, "utf8"),
    ) as { properties: Record<string, unknown> };
    const { releasePath, ...others } = schema.properties;

    expect(files.length).toBeGreaterThan(1);
    expect(naming(files)).toEqual([]);
    expect(releasePath).toBeDefined();
    expect(JSON.stringify({ ...schema, properties: others })).not.toMatch(NAME);
  });

  it("given a repository's own names, when ship.yml is made for it, then it holds those and no other, on a runner of a fixed version", async () => {
    const shell = new RecordingShell();
    shell.seed("gh api repos/arnaud-zg/js-packages/git/ref/tags/shiplane@0.6.0", {
      stdout: JSON.stringify({ object: { sha: "c0ffee", type: "commit" } }),
    });
    const made = await gitHubActionsCiPipeline()
      .create({ root: "/repo", shell })
      .callerWorkflow?.("0.6.0", {
        destinations: ["host/dev", "host/prod"],
        secrets: [],
        features: [],
      });

    const content = made && "content" in made ? made.content : "";
    expect(content).toContain("options: [host/dev, host/prod]");
    expect(content).not.toMatch(NAME);
    // The runner's image is named too: a newer one is taken on purpose, never by itself.
    expect(content).toMatch(/runs-on: ubuntu-\d+\.\d+/);
  });
});
