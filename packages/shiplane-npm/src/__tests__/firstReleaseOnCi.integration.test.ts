import { publishedPackage } from "shiplane/plugin";
import { shipTo, testContext, testUnit } from "shiplane/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

// On GitHub Actions npm publishes only for a workflow it trusts, and it trusts one only for a
// package it already has: a first release cannot come from the runner.

const TRUST_CHECK = "node -e";
const TRUST =
  "npx --yes npm@^11.21.0 trust github @acme/kit --file ship.yml --repo acme/kit --allow-publish --allow-stage-publish --yes";

const setUp = ({ onNpm, trusted }: { onNpm: boolean; trusted: boolean }) => {
  const world = testContext({
    units: [
      testUnit("kit", {
        dir: "packages/kit",
        packageName: "@acme/kit",
        version: "0.2.0",
        module: "published-package",
      }),
    ],
    modules: [publishedPackage({ packageRegistry: npmPackageRegistry({ staged: true }) })],
    yes: true,
  });
  world.source.seed({ tags: { "kit@0.2.0": "head-1" } });
  world.shell.seed(TRUST_CHECK, { status: trusted ? 0 : 1 });
  world.shell.seed("npx --yes npm@^11.15.0 stage list", { stdout: "[]" });
  if (onNpm) {
    world.shell.seed("npm view @acme/kit time", { stdout: '{"0.1.0":"2026-01-01T00:00:00Z"}' });
  }
  world.shell.seed("npm view", { status: 1, stderr: "npm error code E404" });
  const ran = () => world.shell.calls.map(({ command, args }) => [command, ...args].join(" "));
  return { ...world, ran };
};

beforeEach(() => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("ACTIONS_ID_TOKEN_REQUEST_URL", "https://token.example/mint");
  vi.stubEnv("GITHUB_REPOSITORY", "acme/kit");
  vi.stubEnv("GITHUB_WORKFLOW_REF", "acme/kit/.github/workflows/ship.yml@refs/heads/main");
});
afterEach(() => vi.unstubAllEnvs());

describe("Feature: a package npm cannot take from the runner yet", () => {
  it("given a first release on GitHub Actions, when it ships, then nothing is staged and the steps publish it once from a machine, then trust ship.yml", async () => {
    // given
    const { context, output, ran } = setUp({ onNpm: false, trusted: false });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().some((line) => line.includes("stage publish"))).toBe(false);
    expect(output.text).toContain(
      "kit@0.2.0  first release: npm needs it published once from your machine: left for a later run",
    );
    expect(output.lines).toEqual(
      expect.arrayContaining([
        "    1. npm login",
        "    2. pnpm --filter ./packages/kit run --if-present build",
        "    3. pnpm --filter ./packages/kit publish --access public --no-git-checks",
        `    4. ${TRUST}`,
        "    5. npx --yes npm@^11.21.0 trust list @acme/kit",
        "    6. then run the workflow again",
      ]),
    );
  });

  it("given a package already on npm that does not trust the workflow, when it ships, then the steps only set up trust", async () => {
    // given
    const { context, output } = setUp({ onNpm: true, trusted: false });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(output.text).toContain("npm does not trust this workflow to publish it yet");
    expect(output.lines).toContain(`    2. ${TRUST}`);
    expect(output.text).not.toContain("publish --access");
  });

  it("given npm trusts the workflow, when it ships, then it stages as before", async () => {
    // given
    const { context, ran } = setUp({ onNpm: true, trusted: true });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().some((line) => line.includes("stage publish"))).toBe(true);
  });

  it("given a run that left kit for later, when trust is set up and shiplane runs again, then kit stages and the release finishes", async () => {
    // given
    const { context, shell, ran } = setUp({ onNpm: true, trusted: false });
    await shipTo(context, "preview", {});
    shell.seedOnce(TRUST_CHECK, { status: 0 });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().filter((line) => line.includes("stage publish"))).toHaveLength(1);
  });
});
