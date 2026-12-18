import { publishedPackage } from "shiplane/plugin";
import { shipTo, testContext, testUnit } from "shiplane/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { npmPackageRegistry } from "../npm-package-registry.adapter";

// On GitHub Actions npm publishes only for a workflow it trusts, and it trusts one only for a
// package it already has: a first release ships from a person's machine, which then sets up trust.

const TRUST_CHECK = "node -e";
const STAGE = "npx --yes npm@^11.15.0 stage publish";
const TRUST =
  "npx --yes npm@^11.21.0 trust github @acme/kit --file ship.yml --repo acme/kit --allow-publish --allow-stage-publish --yes";

const setUp = ({
  onNpm = false,
  trusted = false,
  remote = "git@github.com:acme/kit.git",
}: { onNpm?: boolean; trusted?: boolean; remote?: string } = {}) => {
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
  world.shell.seed("git remote get-url origin", { stdout: `${remote}\n` });
  world.shell.seed("npx --yes npm@^11.15.0 stage list", { stdout: "[]" });
  if (onNpm) {
    world.shell.seed("npm view @acme/kit time", { stdout: '{"0.1.0":"2026-01-01T00:00:00Z"}' });
  }
  world.shell.seed("npm view", { status: 1, stderr: "npm error code E404" });
  const ran = () => world.shell.calls.map(({ command, args }) => [command, ...args].join(" "));
  return { ...world, ran };
};

const onRunner = () => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("ACTIONS_ID_TOKEN_REQUEST_URL", "https://token.example/mint");
  vi.stubEnv("GITHUB_REPOSITORY", "acme/kit");
  vi.stubEnv("GITHUB_WORKFLOW_REF", "acme/kit/.github/workflows/ship.yml@refs/heads/main");
};
const onMachine = () => vi.stubEnv("GITHUB_ACTIONS", "");
afterEach(() => vi.unstubAllEnvs());

describe("Feature: a package npm cannot take from the runner yet", () => {
  it("given a first release on GitHub Actions, when it ships, then nothing is staged and it says to ship it from a machine", async () => {
    // given
    onRunner();
    const { context, output, ran } = setUp();

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().some((line) => line.startsWith(STAGE))).toBe(false);
    expect(output.text).toContain(
      "first release: npm trusts ship.yml only for a package it already has",
    );
    expect(output.lines).toContain("    shiplane ship kit --channel npm/preview --via local");
  });

  it("given kit already on npm and the workflow not trusted, when it ships on GitHub Actions, then it says the trust command to run once", async () => {
    // given
    onRunner();
    const { context, output, ran } = setUp({ onNpm: true });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().some((line) => line.startsWith(STAGE))).toBe(false);
    expect(output.text).toContain(`npm does not trust ship.yml for it: once, run ${TRUST}`);
  });

  it("given npm trusts the workflow, when it ships on GitHub Actions, then it stages as before", async () => {
    // given
    onRunner();
    const { context, ran } = setUp({ onNpm: true, trusted: true });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().some((line) => line.startsWith(STAGE))).toBe(true);
  });

  it("given a run that left kit for later, when trust is set up and shiplane runs again, then kit stages", async () => {
    // given
    onRunner();
    const { context, shell, ran } = setUp({ onNpm: true });
    await shipTo(context, "preview", {});
    shell.seedOnce(TRUST_CHECK, { status: 0 });

    // when
    const ok = await shipTo(context, "preview", {});

    // then
    expect(ok).toBe(true);
    expect(ran().filter((line) => line.startsWith(STAGE))).toHaveLength(1);
  });
});

describe("Feature: a first release from a machine sets up trust", () => {
  it("given npm never had kit, when it ships from a machine, then it stages, then npm trusts ship.yml for it", async () => {
    // given
    onMachine();
    const { context, ran } = setUp();

    // when
    const ok = await shipTo(context, "preview", { via: "local" });

    // then
    expect(ok).toBe(true);
    const calls = ran();
    expect(calls).toContain(TRUST);
    expect(calls.findIndex((line) => line.startsWith(STAGE))).toBeLessThan(calls.indexOf(TRUST));
  });

  it("given kit is already on npm, when it ships from a machine, then trust is left as it is", async () => {
    // given
    onMachine();
    const { context, ran } = setUp({ onNpm: true });

    // when
    await shipTo(context, "preview", { via: "local" });

    // then
    expect(ran()).not.toContain(TRUST);
  });

  it("given the repository is not on GitHub, when a first release ships from a machine, then no trust is set", async () => {
    // given
    onMachine();
    const { context, ran } = setUp({ remote: "https://gitlab.com/acme/kit.git" });

    // when
    await shipTo(context, "preview", { via: "local" });

    // then
    expect(ran().some((line) => line.includes(" trust github "))).toBe(false);
  });
});
