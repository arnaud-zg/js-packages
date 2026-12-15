import { describe, expect, it } from "vitest";

import type { DeployFlow } from "../../domain/environment";
import { ciPipelineFake } from "../../adapters/ci-pipeline/__fakes__/ci-pipeline.fake";
import { MemoryFiles } from "../../adapters/files/__fakes__/memory-files.fake";
import { packageRegistryFake } from "../../adapters/package-registry/__fakes__/package-registry.fake";
import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { registryDecision } from "../../domain/registry";
import { scopeChoices } from "../../domain/scope";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { publishedPackage } from "../../modules/published-package/published-package.module";
import { TEST_FLOW } from "../../testing/flow";
import { testContext, testUnit } from "../../testing/releaseContext";
import { callerWrite } from "../callerWorkflow";
import { readScope } from "../readScope";
import { shipTo } from "../ship";
import { resolvedOptions } from "../targets";

const API = testUnit("api", {
  module: "backend-service",
  version: "1.0.0",
  options: { service: "acme-api" },
});
const LIB = testUnit("lib", { module: "published-package" });

const given = (config: object, units = [API]) => {
  const world = testContext({
    units,
    modules: [
      backendService({ serverHosting: serverHostingFake() }),
      publishedPackage({ packageRegistry: packageRegistryFake() }),
    ],
  });
  world.source.seed({ tags: { "api@1.0.0": "head" } });
  return {
    ...world,
    context: { ...world.context, release: { ...world.context.release, ...config } },
  };
};

const STRAIGHT: { appFlow: DeployFlow } = {
  appFlow: { path: ["production"], users: "production" },
};
const THREE: { appFlow: DeployFlow } = {
  appFlow: { path: ["dev", "review", "public"], users: "public" },
};

describe("Feature: choosing the steps a release goes through", () => {
  it("given production only, when a release ships, then production gets it with no environment before, its name typed", async () => {
    const { context, prompter, shell, host } = given(STRAIGHT);
    prompter.answer("production", true);

    expect(await shipTo(context, "production", { via: "local" })).toBe(true);

    expect(prompter.asked[0]).toBe('Type "production" to start:');
    expect(shell.calls.map(({ args }) => args.join(" "))).toEqual(["deploy acme-api api@1.0.0"]);
    expect(host.received).toMatchObject([{ destination: "fake/production" }]);
  });

  it.each([
    ["production", {}, "preview"],
    ["review", THREE, "dev"],
    ["public", THREE, "review"],
  ])(
    "given %s asked before what comes first, when it ships, then it refuses",
    async (environment, config, first) => {
      const { context, prompter, output, shell } = given(config);
      if (environment !== "review") prompter.answer(environment);

      await shipTo(context, environment, { via: "local" });

      expect(output.text).toContain(`not on ${first} yet: ship it there first`);
      expect(shell.calls).toEqual([]);
    },
  );

  it("given three environments and a version on the second, when it ships to the third, then it goes, its name typed", async () => {
    const { context, prompter, host } = given(THREE);
    host.seed({ deployments: [{ title: "Deploy api@1.0.0 to review", state: "done" }] });
    prompter.answer("public", true);

    expect(await shipTo(context, "public", { via: "local" })).toBe(true);

    expect(prompter.asked[0]).toBe('Type "public" to start:');
    expect(host.received).toMatchObject([{ destination: "fake/public" }]);
  });

  it("given three environments, when --yes ships to the one users are on, then it refuses, and not for the others", async () => {
    const { context, output, host } = given(THREE);
    const yes = { ...context, options: { yes: true, ci: false } };

    expect(await shipTo(yes, "public", { via: "local" })).toBe(false);
    expect(output.text).toContain("No --yes on public");
    expect(await shipTo(yes, "dev", { via: "local" })).toBe(true);
    expect(host.received).toMatchObject([{ destination: "fake/dev" }]);
  });

  it.each([
    ["production", STRAIGHT, "1.0.0 released, not on production yet", true],
    ["dev", THREE, "1.0.0 released, not on dev yet", true],
    ["review", THREE, "1.0.0 is not on dev yet: release it there first", false],
  ])(
    "given a tagged app, when %s's scope is read, then it says where it stands",
    async (environment, config, hint, pending) => {
      const { context } = given(config);

      const info = await readScope(context, environment);
      const [choice] = scopeChoices(info, environment, config.appFlow);

      expect(choice).toMatchObject({ pending, hint });
    },
  );

  it("given an option written per environment, when it is read, then each name has its value", () => {
    const { context } = given(THREE);
    const module = backendService({ serverHosting: serverHostingFake() });
    const unit = testUnit("api", {
      module: "backend-service",
      options: { service: "acme", url: { dev: "d", review: "s", public: "p" } },
    });

    const urls = THREE.appFlow.path.map(
      (name) => resolvedOptions(module, unit, name, context.release.units, THREE.appFlow.path).url,
    );

    expect(urls).toEqual(["d", "s", "p"]);
  });

  it.each([
    ["production", TEST_FLOW, "not-on-previous"],
    ["production", STRAIGHT.appFlow, "publish"],
    ["public", THREE.appFlow, "not-on-previous"],
    ["dev", THREE.appFlow, "publish"],
  ])(
    "given a registry asked for %s, when it decides, then the environment before counts",
    async (environment, flow, ship) => {
      const decided = await registryDecision({
        environment,
        flow,
        facts: {
          tagged: () => Promise.resolve(true),
          published: () => Promise.resolve(false),
          sinceTagOnlyVersionFiles: () => Promise.resolve(true),
          onDistTag: () => Promise.resolve(false),
        },
      });

      expect(decided).toBe(ship);
    },
  );
});

describe("Feature: ship.yml lists what the config says", () => {
  it.each([
    ["apps", {}, [API], ["fake/preview", "fake/production"]],
    ["apps on production only", STRAIGHT, [API], ["fake/production"]],
    ["apps on three", THREE, [API], ["fake/dev", "fake/review", "fake/public"]],
    ["packages", STRAIGHT, [LIB], ["fake/production", "fake/try"]],
    ["both", {}, [API, LIB], ["fake/preview", "fake/production", "fake/try"]],
  ])("given %s, when setup writes it, then it asks for those", async (_, config, units, listed) => {
    const { context } = given(config, units);
    const asked: unknown[] = [];
    const pipeline = ciPipelineFake();
    Object.assign(pipeline.fake, {
      callerWorkflow: (_version: string, needs: { destinations?: string[] }) => {
        asked.push(needs.destinations);
        return Promise.resolve({ error: "asked" });
      },
    });
    const release = { ...context.release, flow: { ...context.release.flow, ciPipeline: pipeline } };

    await callerWrite(
      {
        ...context,
        root: "/repo",
        adapters: [],
        version: "0.6.0",
        files: new MemoryFiles(),
        load: () => Promise.resolve(release),
      },
      release,
    );

    expect(asked).toEqual([listed]);
  });
});
