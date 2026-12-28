import { describe, expect, it } from "vitest";

import type { ServiceAdapter } from "../../ports/adapter.port";
import type { CallerNeeds, CiPipelinePort } from "../../ports/ci-pipeline.port";
import type { SetupContext } from "../setupContext";
import { CiPipelineFake } from "../../adapters/ci-pipeline/__fakes__/ci-pipeline.fake";
import { packageRegistryFake } from "../../adapters/package-registry/__fakes__/package-registry.fake";
import { serverHostingFake } from "../../adapters/server-hosting/__fakes__/server-hosting.fake";
import { SourceControlFake } from "../../adapters/source-control/__fakes__/source-control.fake";
import { backendService } from "../../modules/backend-service/backend-service.module";
import { publishedPackage } from "../../modules/published-package/published-package.module";
import { memoryRepository } from "../../testing/memoryRepository";
import { testContext, testUnit } from "../../testing/releaseContext";
import { callerNeedsOf } from "../callerWorkflow";
import { doctor } from "../doctor";
import { doctorCi } from "../doctorCi";
import { callerFor, SHIP_YML } from "./callerWorld";
import { pathWorld } from "./pathWorld";

// What the CI pipeline offers, checks and runs for a release with a `releasePath`: each platform's
// steps, and where it tries a branch.

const OWN_TRY = { staging: "api-s", live: "api", try: "api-t" };

const onPath = (service: Record<string, string> = OWN_TRY) => {
  const { context } = testContext({
    units: [
      testUnit("api", { module: "backend-service", options: { service } }),
      testUnit("sdk", { module: "published-package" }),
    ],
    modules: [
      backendService({ serverHosting: { ...serverHostingFake(), name: "cloud" } }),
      publishedPackage({ packageRegistry: { ...packageRegistryFake(), name: "registry" } }),
    ],
    appFlow: { path: ["staging", "live"], users: "live" },
  });
  return context;
};

const ALL = [
  "cloud/staging",
  "cloud/live",
  "registry/staging",
  "registry/live",
  "cloud/try",
  "registry/try",
];

/** The version of every unit here, as `testUnit` gives it. */
const VERSION = "0.1.0";

/** The step that ships, as the pipeline pins it. */
const USES = /^.*uses:.*$/m.exec(callerFor("0.6.0"))?.[0] ?? "";

const shipYml = (options: string, first: string, ref: string) =>
  [
    "# Ours: keep this line.",
    "name: Ship",
    "permissions:",
    "  contents: write",
    "  id-token: write",
    "  issues: write",
    "  pull-requests: write",
    "        type: choice",
    `        options: [${options}]`,
    `        default: ${first}`,
    "    steps:",
    "          ref: " + ref,
    USES,
    "",
  ].join("\n");

const doctored = (
  ship: string,
  service?: Record<string, string>,
  autoRelease?: readonly string[],
) => {
  const repo = memoryRepository({ [SHIP_YML]: ship }, []);
  const release = onPath(service);
  if (autoRelease) release.release.appFlow = { ...release.release.appFlow, autoRelease };
  const ciPipeline: ServiceAdapter<CiPipelinePort> = {
    name: "calling",
    create: () =>
      Object.assign(new CiPipelineFake(), {
        offers: (content: string, name: string) =>
          (/options: \[(.*)\]/.exec(content)?.[1] ?? "").split(", ").includes(name),
        callerWorkflow: (_version: string, { destinations }: CallerNeeds) =>
          Promise.resolve({
            file: SHIP_YML,
            content: shipYml(destinations.join(", "), destinations[0] ?? "", "${{ inputs.ref }}"),
            pin: "sha-0.6.0",
          }),
      }),
  };
  const context: SetupContext = {
    ...repo.context,
    version: "0.6.0",
    load: () =>
      Promise.resolve({
        ...release.release,
        flow: { ...release.release.flow, ciPipeline },
      }),
    compose: (loaded) => ({ ...release, release: loaded }),
  };
  return { ...repo, context, services: release.services };
};

describe("Feature: the workflow of a release path", () => {
  it("given apps and packages, when the workflow is made, then it offers each platform's steps and tries, packages included", () => {
    const needs = callerNeedsOf(onPath().release);

    expect(needs.destinations).toEqual(ALL);
  });

  it("given an app that names no test place, when the workflow is made, then its platform offers no try", () => {
    const needs = callerNeedsOf(onPath({ staging: "api-s", live: "api" }).release);

    expect(needs.destinations).not.toContain("cloud/try");
    expect(needs.destinations).toContain("registry/try");
  });

  it("given a ship.yml from before the path, when the person agrees, then its list, its default and the ref it checks out follow, the rest kept", async () => {
    const before = shipYml(
      "snapshot, rc, latest, cloud/staging",
      "snapshot",
      "${{ contains(fromJSON('[\"cloud/staging\"]'), inputs.destination) && inputs.ref || '' }}",
    );
    const { context, prompter, files } = doctored(before);
    prompter.answer(true);

    await doctor(context);

    expect(files.read(SHIP_YML)).toBe(
      shipYml(ALL.join(", "), "cloud/staging", "${{ inputs.ref }}"),
    );
  });

  it("given a ship.yml already on the path, when doctor runs, then it asks nothing", async () => {
    const { context, prompter } = doctored(
      shipYml(ALL.join(", "), "cloud/live", "${{ inputs.ref }}"),
    );

    expect(await doctor(context)).toBe(true);

    expect(prompter.asked).toEqual([]);
  });
});

describe("Feature: doctor names a path that would reach users early", () => {
  const ship = shipYml(ALL.join(", "), "cloud/staging", "${{ inputs.ref }}");

  it("given packages with a required test step, when doctor runs, then it says users could install the version early, and what to write", async () => {
    const { context, output } = doctored(ship);

    expect(await doctor(context)).toBe(true);

    expect(output.text).toContain(
      'sdk  users can install the version staging publishes before you approve it: write { name: "staging", optional: true }',
    );
  });

  it("given two steps on the same app, when doctor runs, then it names both", async () => {
    const { context, output } = doctored(ship, { ...OWN_TRY, staging: "api" });

    await doctor(context);

    expect(output.text).toContain("api  staging and live are the same place: give each its own");
  });

  it("given a place for each step, when doctor runs, then it says nothing of it", async () => {
    const { context, output } = doctored(ship);

    await doctor(context);

    expect(output.text).not.toContain("the same place");
  });
});

describe("Feature: doctor protects a step from a try", () => {
  const ship = shipYml(ALL.join(", "), "cloud/staging", "${{ inputs.ref }}");

  it("given a try that is the users' own app, when doctor runs, then it warns and names the step", async () => {
    const { context, output } = doctored(ship, { ...OWN_TRY, try: "api" });

    await doctor(context);

    expect(output.text).toContain("api  its try is the same place as live: give it one of its own");
  });

  it("given a try of its own, when doctor runs, then it warns of nothing", async () => {
    const { context, output } = doctored(ship);

    await doctor(context);

    expect(output.text).not.toContain("same place");
  });
});

describe("Feature: a runner on a release path", () => {
  const run = async (channel: string) => {
    const { context, output } = doctored("");
    const ok = await doctorCi(context, { units: [], channel });
    return { ok, output };
  };

  it.each(["registry/staging", "cloud/live", "cloud/try", "registry/try"])(
    "given %s, when the runner checks it, then it passes",
    async (destination) => {
      const { ok, output } = await run(destination);

      expect(output.text).toContain(`✓ destination  ${destination}`);
      expect(ok).toBe(true);
    },
  );

  it.each(["latest", "rc", "staging"])(
    "given %s, which is no destination of the path, when the runner checks it, then it stops and lists those there are",
    async (channel) => {
      const { ok, output } = await run(channel);

      expect(ok).toBe(false);
      expect(output.text).toContain(`unknown destination "${channel}": ${ALL.join(", ")}`);
    },
  );
});

describe("Feature: a runner checks what autoRelease needs before anything is tagged", () => {
  const run = async (
    units: readonly string[],
    {
      channel = "cloud/staging",
      autoRelease = ["staging"],
      tags = {},
    }: {
      channel?: string;
      autoRelease?: readonly string[];
      tags?: Record<string, string>;
    } = {},
  ) => {
    const { context, output, services } = doctored("", OWN_TRY, autoRelease);
    services.sourceControl = new SourceControlFake().seed({ tagsAllowed: false, tags });
    return { ok: await doctorCi(context, { units, channel }), text: output.text };
  };

  it("given a run that may not push tags, when it names an app, then it stops and says how to allow it", async () => {
    const { ok, text } = await run(["api"]);

    expect(ok).toBe(false);
    expect(text).toContain("this run may not push tags, and autoRelease on staging makes them");
    expect(text).toContain("contents: write");
  });

  it("given an app the destination does not ship, when it is named, then it stops and lists those it does", async () => {
    const { ok, text } = await run(["sdk"]);

    expect(ok).toBe(false);
    expect(text).toContain("sdk never goes to cloud/staging: known [api]");
  });

  it.each([
    ["no unit is named", [], {}],
    ["its tag is there already", ["api"], { tags: { [`api@${VERSION}`]: "head" } }],
    ["the step has no autoRelease", ["api"], { autoRelease: ["other"] }],
    ["it goes to the last step", ["api"], { channel: "cloud/live" }],
  ])("given %s, when it may not push tags, then it passes", async (_case, units, options) => {
    expect((await run(units, options)).ok).toBe(true);
  });
});

describe("Feature: the workflow may push tags only when a step has autoRelease", () => {
  it.each([
    [["staging"], { contents: "write", "pull-requests": "write" }],
    [["live"], { contents: "write" }],
    [undefined, undefined],
  ])("given autoRelease on %j, when the workflow is made, then it asks for %j", (steps, asked) => {
    const { release } = onPath();
    const flow = { ...release.appFlow, ...(steps ? { autoRelease: steps } : {}) };

    expect(callerNeedsOf({ ...release, appFlow: flow }).permissions).toEqual(asked);
  });

  it.each([
    [undefined, { "pull-requests": "write" }],
    [false, undefined],
  ])(
    "given a site and cleanTries %s, when the workflow is made, then it asks for %j",
    (cleanTries, asked) => {
      const { context } = pathWorld(["staging", "live"], [{ name: "site", site: true }]);

      expect(callerNeedsOf({ ...context.release, cleanTries }).permissions).toEqual(asked);
    },
  );
});
