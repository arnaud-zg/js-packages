import { afterEach, describe, expect, it } from "vitest";

import type { Workspace } from "../../../testing/workspace";
import { loadReleaseOnDisk } from "../../../cli/compose";
import { pathLine } from "../../../domain/releasePath";
import {
  FAKES_CATALOG,
  MODULE_CONFIG,
  SERVER_UNIT,
  YAML_MODULE_CONFIG,
} from "../../../testing/moduleConfig";
import { createWorkspace, packageJson, SOURCE_ALIASES } from "../../../testing/workspace";
import { pathsOf, unitFlow } from "../../targets";
import { optionsFor } from "../optionsFor";

let workspace: Workspace | undefined;
afterEach(() => workspace?.remove());

const PROMOTE = 'releasePath: ["preview", "production"],';
const SERVER = "backendService({ serverHosting: server })";

/** The config with its path in place of its usual one, and the API's own path when it has one. */
const configWith = (releasePath: string, own?: string) =>
  MODULE_CONFIG.replace(PROMOTE, `releasePath: ${releasePath},`).replace(
    SERVER,
    own ? `backendService({ serverHosting: server, releasePath: ${own} })` : SERVER,
  );

const loadWith = (files: Record<string, string>) => {
  workspace = createWorkspace({
    "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
    "apps/api/package.json": packageJson("@acme/api", "0.4.2"),
    "apps/api/shiplane.unit.yml": SERVER_UNIT,
    "apps/admin/package.json": packageJson("@acme/admin", "0.1.2"),
    ...files,
  });
  return loadReleaseOnDisk(workspace.root, { aliases: SOURCE_ALIASES });
};

const messages = async (files: Record<string, string>) =>
  (await loadWith(files)).problems.map(({ message }) => message).join("\n");

describe("the steps a release goes through", () => {
  it.each([
    ['["preview", "production"]', "preview → production (users)"],
    [
      '[{ name: "preview", optional: true }, "production"]',
      "preview (optional) → production (users)",
    ],
    ['[{ name: "preview" }, "production"]', "preview → production (users)"],
  ])("given releasePath %s, when the release loads, then it reads %s", async (written, line) => {
    const release = await loadWith({ "shiplane.config.ts": configWith(written) });

    expect(release.problems).toEqual([]);
    expect(pathLine(release.appFlow)).toBe(line);
  });

  it("given the same path in TypeScript and in YAML, when each loads, then both give the same steps to the release and to a module", async () => {
    const fromTs = await loadWith({
      "shiplane.config.ts": configWith(
        '[{ name: "testing", optional: true }, "preview", "production"]',
        '["preview", "production"]',
      ),
    });
    workspace?.remove();
    const fromYaml = await loadWith({
      "shiplane/adapters/fakes.ts": FAKES_CATALOG,
      "shiplane.yml": YAML_MODULE_CONFIG.replace(
        "releasePath: [preview, production]",
        "releasePath:\n  - { name: testing, optional: true }\n  - preview\n  - production",
      ).replace(
        "- use: backend-service\n",
        "- use: backend-service\n    releasePath: [preview, production]\n",
      ),
    });
    const steps = ({ problems, appFlow, modules }: typeof fromTs) => ({
      problems,
      appFlow,
      api: unitFlow({ release: { appFlow, modules } }, { module: "backend-service" }).path,
    });

    expect(steps(fromTs)).toEqual({
      problems: [],
      appFlow: {
        path: ["testing", "preview", "production"],
        users: "production",
        optional: ["testing"],
      },
      api: ["preview", "production"],
    });
    expect(steps(fromYaml)).toEqual(steps(fromTs));
  });

  it.each([
    ["[]", "it names at least one step"],
    ['"production"', "it is a list of steps"],
    ['[{ name: "production", when: "later" }]', "it is a list of steps"],
    ['["preview", "preview"]', "preview is named twice"],
    ['["preview", { name: "production", optional: true }]', "production is the last step"],
    ['[{ name: "preview", autoRelease: "yes" }, "production"]', "it is a list of steps"],
    ['["try", "production"]', '"try" is where a branch is tried'],
    ['["preview", "latest"]', "give the step another name"],
    ['["v1", "production"]', '"v1" cannot name a step'],
    ['["Pre View", "production"]', '"Pre View" cannot name a step'],
  ])("given releasePath %s, when the release loads, then it says %s", async (written, said) => {
    const problems = await messages({ "shiplane.config.ts": configWith(written) });

    expect(problems).toContain("releasePath: ");
    expect(problems).toContain(said);
  });
});

describe("a release path taken from a preset", () => {
  const STEPS = ["nightly", "alpha", "beta", "rc", "production"];
  const TESTS = STEPS.slice(0, -1);
  const STANDARD = { path: STEPS, users: "production", optional: TESTS, autoRelease: STEPS };

  const inYaml = (releasePath: string) =>
    loadWith({
      "shiplane/adapters/fakes.ts": FAKES_CATALOG,
      "shiplane.yml": YAML_MODULE_CONFIG.replace(
        "releasePath: [preview, production]",
        `releasePath: ${releasePath}`,
      ),
    });
  // The fakes' unit files name other steps: only what the config itself says is read here.
  const pathFrom = async (format: string, written: string) => {
    const release = await (format === "YAML"
      ? inYaml(written)
      : loadWith({ "shiplane.config.ts": configWith(written) }));
    expect(release.problems.map(({ message }) => message).join()).not.toContain("releasePath");
    return release.appFlow;
  };

  it.each(["TypeScript", "YAML"])(
    "given the preset's name in %s, when the release loads, then only the last step is required and each has autoRelease",
    async (format) => {
      expect(await pathFrom(format, '"early-access"')).toEqual(STANDARD);
      workspace?.remove();
      expect(await pathFrom(format, '{ preset: "early-access" }')).toEqual(STANDARD);
    },
  );

  it.each([
    ["TypeScript", "preview-first", ["preview", "production"]],
    ["YAML", "preview-first", ["preview", "production"]],
    ["TypeScript", "straight-to-production", ["production"]],
    ["YAML", "straight-to-production", ["production"]],
  ])(
    "given in %s the preset %s, when the release loads, then each step is required and has autoRelease",
    async (format, preset, path) => {
      expect(await pathFrom(format, `"${preset}"`)).toEqual({
        path,
        users: "production",
        autoRelease: path,
      });
    },
  );

  it.each(["TypeScript", "YAML"])(
    "given changes to it in %s, when the release loads, then they win and the rest stays",
    async (format) => {
      const written =
        '{ preset: "early-access", steps: { alpha: false, rc: { optional: false }, production: { autoRelease: false } } }';

      expect(await pathFrom(format, written)).toEqual({
        path: ["nightly", "beta", "rc", "production"],
        users: "production",
        optional: ["nightly", "beta"],
        autoRelease: ["nightly", "beta", "rc"],
      });
    },
  );

  it("given quests for one of its steps, when the release loads, then that step asks them", async () => {
    const flow = await pathFrom(
      "TypeScript",
      '{ preset: "early-access", steps: { production: { quests: { Tested: { check: () => ({ met: true }) } } } } }',
    );

    expect(Object.keys(flow.quests?.production ?? {})).toEqual(["Tested"]);
    expect(flow.autoRelease).toEqual(STEPS);
  });

  it.each([
    [
      '"fancy"',
      '"fancy" is no preset: it is a list of steps, or one of these. early-access is nightly (optional)',
    ],
    ["{ steps: { rc: false } }", "preview-first is preview → production (users)"],
    ['{ preset: "early-access", step: {} }', "a preset takes preset and steps, not step"],
    ['{ preset: "early-access", steps: ["rc"] }', "its changes by step"],
    [
      '{ preset: "early-access", steps: { qa: false } }',
      'qa is not a step of "early-access": nightly',
    ],
    [
      '{ preset: "preview-first", steps: { rc: false } }',
      'rc is not a step of "preview-first": preview, pro',
    ],
    [
      '{ preset: "straight-to-production", steps: { production: false } }',
      "it names at least one step",
    ],
    ['{ preset: "early-access", steps: { rc: true } }', "rc takes false to leave it out"],
    ['{ preset: "early-access", steps: { rc: { name: "qa" } } }', "rc takes false to leave it out"],
    ['{ preset: "early-access", steps: { rc: { auto: true } } }', "rc takes false to leave it out"],
    ['{ preset: "early-access", steps: { production: { optional: true } } }', "never optional"],
  ])("given releasePath %s, when the release loads, then it says %s", async (written, said) => {
    const problems = await messages({ "shiplane.config.ts": configWith(written) });

    expect(problems).toContain("releasePath: ");
    expect(problems).toContain(said);
  });
});

describe("a step a run releases to on its own", () => {
  const AUTO = { path: ["preview", "production"], users: "production", autoRelease: ["preview"] };

  it("given autoRelease in TypeScript and in YAML, when each loads, then both say it of that step", async () => {
    const fromTs = await loadWith({
      "shiplane.config.ts": configWith('[{ name: "preview", autoRelease: true }, "production"]'),
    });
    workspace?.remove();
    const fromYaml = await loadWith({
      "shiplane/adapters/fakes.ts": FAKES_CATALOG,
      "shiplane.yml": YAML_MODULE_CONFIG.replace(
        "releasePath: [preview, production]",
        "releasePath:\n  - { name: preview, autoRelease: true }\n  - production",
      ),
    });

    expect([fromTs.problems, fromYaml.problems]).toEqual([[], []]);
    expect(fromTs.appFlow).toEqual(AUTO);
    expect(fromYaml.appFlow).toEqual(AUTO);
  });

  it("given autoRelease on the last step, when the release loads, then a run may release to users", async () => {
    const release = await loadWith({
      "shiplane.config.ts": configWith(
        '[{ name: "preview", autoRelease: true }, { name: "production", autoRelease: true }]',
      ),
    });

    expect(release.problems).toEqual([]);
    expect(release.appFlow).toEqual({ ...AUTO, autoRelease: ["preview", "production"] });
  });

  it("given autoRelease: false, when the release loads, then it is as if it was not written", async () => {
    const release = await loadWith({
      "shiplane.config.ts": configWith('[{ name: "preview", autoRelease: false }, "production"]'),
    });

    expect(release.appFlow).toEqual({ path: ["preview", "production"], users: "production" });
  });
});

describe("a module with fewer steps than the release", () => {
  const THREE = '["testing", "preview", "production"]';

  it("given an app on its own two steps of three, when its values are read, then its unit file names only those two", async () => {
    const release = await loadWith({
      "shiplane.config.ts": configWith(THREE, '["preview", "production"]'),
    });
    const [api] = release.units;

    expect(release.problems).toEqual([]);
    expect(api && optionsFor(api, "preview", release.units, pathsOf({ release }))).toMatchObject({
      app: "api-preview",
    });
  });

  it.each([
    ['["production", "preview"]', "its steps keep the release's order"],
    ['["qa", "production"]', "qa is not a step of the release's"],
    ['["testing", "preview"]', "it ends at production, where users are"],
    ["[]", "it names at least one step"],
    [
      '[{ name: "preview", autoRelease: true }, "production"]',
      "autoRelease goes on the steps of the release's own releasePath",
    ],
  ])("given its path is %s, when the release loads, then it says %s", async (own, said) => {
    const problems = await messages({ "shiplane.config.ts": configWith(THREE, own) });

    expect(problems).toContain(`the releasePath of backend-service: ${said}`);
  });

  it("given an app on more steps reads its address, when the release loads, then it names the step with no address", async () => {
    const release = await loadWith({
      "shiplane.config.ts": configWith(THREE, '["preview", "production"]'),
      "apps/admin/shiplane.unit.yml":
        "module: web-app\nproject: admin\nbuild:\n  env:\n    API_URL: ${units.api.url}\n",
    });

    expect(release.problems).toEqual([
      expect.objectContaining({
        file: "apps/admin/shiplane.unit.yml",
        line: 5,
        message: '"admin" reads api.url on testing, where api never goes',
      }),
    ]);
  });
});

describe("where a unit file says a branch is tried", () => {
  const config = { "shiplane.config.ts": configWith('["preview", "production"]') };
  const withTry = (value: string) => ({
    ...config,
    "apps/api/shiplane.unit.yml": SERVER_UNIT.replace(
      "  production: api-production\n",
      `  production: api-production\n  try: ${value}\n`,
    ),
  });

  it("given one shared place named try, when the release loads, then the steps keep their own values", async () => {
    const release = await loadWith(withTry("api-try"));
    const [api] = release.units;

    expect(release.problems).toEqual([]);
    expect(api && optionsFor(api, "production", release.units, pathsOf({ release }))).toMatchObject(
      { app: "api-production" },
    );
  });

  it.each(["[api-try-1, api-try-2]", '"api-{branch}"'])(
    "given try is %s, when the release loads, then it asks for one place, with its line",
    async (value) => {
      const release = await loadWith(withTry(value));

      expect(release.problems).toEqual([
        {
          file: "apps/api/shiplane.unit.yml",
          line: 5,
          message: "try takes one place for now, such as api-production-try",
        },
      ]);
    },
  );
});
