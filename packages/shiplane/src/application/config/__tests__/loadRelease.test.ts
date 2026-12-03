import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { Workspace } from "../../../testing/workspace";
import { loadReleaseOnDisk as loadRelease } from "../../../cli/compose";
import { TEST_FLOW } from "../../../testing/flow";
import { ADMIN_UNIT, MODULE_CONFIG, SERVER_UNIT } from "../../../testing/moduleConfig";
import { createWorkspace, packageJson, SOURCE_ALIASES } from "../../../testing/workspace";
import { optionsFor } from "../optionsFor";

let workspace: Workspace | undefined;

const setUp = (files: Record<string, string>) => {
  workspace = createWorkspace({
    "pnpm-workspace.yaml": "packages:\n  - apps/*\n  - packages/*\n",
    "shiplane.config.ts": MODULE_CONFIG,
    "apps/api/package.json": packageJson("@acme/api", "0.4.2"),
    "apps/admin/package.json": packageJson("@acme/admin", "0.1.2"),
    "packages/ui/package.json": packageJson("@acme/ui", "0.1.0"),
    ...files,
  });
  return workspace;
};

const load = (root: string) => loadRelease(root, { aliases: SOURCE_ALIASES });

afterEach(() => workspace?.remove());

describe("finding what ships", () => {
  it("given the files still named release.config.ts and release.unit.yml, when the release loads, then they load and each is listed to rename", async () => {
    workspace = createWorkspace({
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n",
      "release.config.ts": MODULE_CONFIG,
      "apps/api/package.json": packageJson("@acme/api", "0.4.2"),
      "apps/api/release.unit.yml": SERVER_UNIT,
    });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.units.map(({ name, file }) => ({ name, file }))).toEqual([
      { name: "api", file: "apps/api/release.unit.yml" },
    ]);
    expect(release.renames).toEqual([
      { from: "release.config.ts", to: "shiplane.config.ts" },
      { from: "apps/api/release.unit.yml", to: "apps/api/shiplane.unit.yml" },
    ]);
  });

  it("given a config still setting the removed commitsWithoutChangeset, when the release loads, then it loads with no problem", async () => {
    workspace = setUp({ "apps/api/shiplane.unit.yml": SERVER_UNIT });
    fs.writeFileSync(
      path.join(workspace.root, "shiplane.config.ts"),
      MODULE_CONFIG.replace(
        "defineRelease({",
        'defineRelease({\n  commitsWithoutChangeset: "release",',
      ),
    );

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.units.map(({ name }) => name)).toEqual(["api"]);
  });

  it("given both names next to an app, when the release loads, then shiplane.unit.yml wins and nothing is to rename", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "apps/api/release.unit.yml": "module: nothing\n",
    });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.renames).toEqual([]);
  });

  it("given a single package at the repository root, when the release loads, then its unit is named after its package, not the folder it was cloned into", async () => {
    workspace = createWorkspace({
      "shiplane.config.ts": MODULE_CONFIG,
      "package.json": packageJson("@arnaud-zg/configs", "0.4.0"),
      "shiplane.unit.yml": SERVER_UNIT,
    });

    const release = await load(workspace.root);

    expect(release.units.map(({ name, dir }) => ({ name, dir }))).toEqual([
      { name: "configs", dir: "." },
    ]);
  });

  it("given a unit file next to two apps, when the release loads, then each app is a unit with its module, version and folder", async () => {
    const { root } = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "apps/admin/shiplane.unit.yml": ADMIN_UNIT,
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(
      release.units.map(({ name, module, version, dir, packageName }) => ({
        name,
        module,
        version,
        dir,
        packageName,
      })),
    ).toEqual([
      {
        name: "api",
        module: "backend-service",
        version: "0.4.2",
        dir: "apps/api",
        packageName: "@acme/api",
      },
      {
        name: "admin",
        module: "web-app",
        version: "0.1.2",
        dir: "apps/admin",
        packageName: "@acme/admin",
      },
    ]);
  });

  it("given a folder with no unit file, when the release loads, then it is not shipped", async () => {
    const { root } = setUp({ "apps/api/shiplane.unit.yml": SERVER_UNIT });

    const release = await load(root);

    expect(release.units.map(({ name }) => name)).toEqual(["api"]);
  });

  it("given folders listed in the root config, when the release loads, then only those are looked at", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'units: ["services/*"],\n  modules: [',
      ),
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "services/billing/package.json": packageJson("billing", "2.0.0"),
      "services/billing/shiplane.unit.yml": SERVER_UNIT,
    });

    const release = await load(root);

    expect(release.units.map(({ dir }) => dir)).toEqual(["services/billing"]);
  });

  it("given package.json workspaces and no pnpm workspace file, when the release loads, then those folders are looked at", async () => {
    workspace = createWorkspace({
      "package.json": JSON.stringify({ workspaces: ["services/*"] }),
      "shiplane.config.ts": MODULE_CONFIG,
      "services/billing/package.json": packageJson("billing", "2.0.0"),
      "services/billing/shiplane.unit.yml": SERVER_UNIT,
    });

    const release = await load(workspace.root);

    expect(release.units.map(({ name }) => name)).toEqual(["billing"]);
  });

  it("given no root config, when the release loads, then it says how to create one", async () => {
    workspace = createWorkspace({ "pnpm-workspace.yaml": "packages:\n  - apps/*\n" });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        message: expect.stringContaining("No shiplane.config.ts"),
        hint: expect.stringContaining("shiplane setup"),
      }),
    ]);
  });
});

describe("values that differ per environment", () => {
  it("given a value per environment, when preview and production are read, then each gets its own", async () => {
    const { root } = setUp({ "apps/api/shiplane.unit.yml": SERVER_UNIT });

    const release = await load(root);
    const [api] = release.units;

    expect(api && optionsFor(api, "preview", release.units, TEST_FLOW.path)).toMatchObject({
      app: "api-preview",
    });
    expect(api && optionsFor(api, "production", release.units, TEST_FLOW.path)).toMatchObject({
      app: "api-production",
    });
  });

  it("given an app that reads another app's url, when it is read per environment, then it gets that environment's url and ships after it", async () => {
    const { root } = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "apps/admin/shiplane.unit.yml": ADMIN_UNIT,
    });

    const release = await load(root);
    const admin = release.units.find(({ name }) => name === "admin");

    expect(admin?.after).toEqual(["api"]);
    expect(admin && optionsFor(admin, "production", release.units, TEST_FLOW.path)).toEqual({
      project: "admin-site",
      build: { env: { API_URL: "https://api.example.com" } },
    });
  });

  it("given an app that reads an app with no unit file, when the release loads, then the problem names the missing app", async () => {
    const { root } = setUp({ "apps/admin/shiplane.unit.yml": ADMIN_UNIT });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        file: "apps/admin/shiplane.unit.yml",
        line: 5,
        message: expect.stringContaining('"api" has no shiplane.unit.yml'),
      }),
    ]);
  });

  it("given two apps that read each other, when the release loads, then the later one is told it reads an app released after it", async () => {
    const { root } = setUp({
      "apps/api/shiplane.unit.yml": `${SERVER_UNIT.replace("url:\n  preview: https://api-preview.example.com\n  production: https://api.example.com", "url: ${units.admin.project}")}`,
      "apps/admin/shiplane.unit.yml": ADMIN_UNIT,
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        file: "apps/api/shiplane.unit.yml",
        message: '"api" reads admin.project, which is released after it',
        hint: "move web-app before backend-service in the modules of shiplane.config.ts",
      }),
    ]);
  });
});

describe("how tags are named", () => {
  it("given a tag format named by its kind, when the release loads, then the tag uses that format", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'tag: "plugin",\n  modules: ['),
    });

    const release = await load(root);

    expect(release.tagFormat).toBe("{name}--v{version}");
  });

  it("given no tag in the config, when the release loads, then tags use the package format", async () => {
    const { root } = setUp({});

    const release = await load(root);

    expect(release.tagFormat).toBe("{name}@{version}");
  });

  it("given a tag that is neither a known name nor a format, when the release loads, then it lists the names", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'tag: "plugins",\n  modules: ['),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain('"plugin"');
  });
});

describe("the test version's pull request comment", () => {
  it("given a testComment in the config, when the release loads, then it is the comment's template", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'testComment: "Try it: {install}",\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.testComment).toBe("Try it: {install}");
  });

  it("given a testComment that is not text, when the release loads, then it says what it takes", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", "testComment: 1,\n  modules: ["),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain("testComment is a template");
  });
});

describe("which channel a branch's test release publishes on", () => {
  it("given a preset from shiplane, when the release loads, then it is the preset's branch map", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "  perEnv,",
        "  perEnv,\n  testReleases,",
      ).replace(
        "modules: [",
        'testRelease: { ...testReleases.gitflow, "feat/*": "alpha" },\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.testRelease).toEqual({
      develop: "nightly",
      "release/*": "beta",
      "hotfix/*": "rc",
      "feat/*": "alpha",
    });
  });

  it("given a branch mapped to latest, when the release loads, then it says latest is the real release's", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'testRelease: { main: "latest" },\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain('testRelease "main": latest');
  });

  it("given no testRelease, when the release loads, then it has none: every branch a snapshot", async () => {
    const { root } = setUp({ "shiplane.config.ts": MODULE_CONFIG });

    expect((await load(root)).testRelease).toBeUndefined();
  });
});

describe("tags that would collide", () => {
  it("given a tag format without the name and two units, when the release loads, then it says their tags would collide", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'tag: "single",\n  modules: ['),
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "apps/admin/shiplane.unit.yml": ADMIN_UNIT,
    });

    const release = await load(root);

    expect(release.problems.map(({ message }) => message)).toContainEqual(
      expect.stringContaining("would share each tag"),
    );
  });
});

describe("how the release talks", () => {
  it("given the config turns the mascot off and stays verbose, when the release loads, then it keeps both choices", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        "display: { verbose: true, mascot: false },\n  modules: [",
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.display).toEqual({ verbose: true, mascot: false });
  });
});

describe("how a ship goes", () => {
  it("given via local in the config, when the release loads, then it keeps it", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'via: "local",\n  modules: ['),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.via).toBe("local");
  });

  it("given via ci in the config, when the release loads, then it ships through the CI pipeline", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'via: "ci",\n  modules: ['),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.via).toBe("ci");
  });

  it("given a via that names a provider, when the release loads, then it names the two ways", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", 'via: "github",\n  modules: ['),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain('via is "ci" (the CI pipeline) or "local"');
  });
});

describe("mistakes in a unit file", () => {
  it("given a misspelt key, when the release loads, then the problem gives the file, the line and the key it meant", async () => {
    const { root } = setUp({
      "apps/admin/shiplane.unit.yml": "module: web-app\nprojet: admin-site\n",
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      {
        file: "apps/admin/shiplane.unit.yml",
        line: 2,
        message: 'unknown key "projet" for web-app',
        hint: 'did you mean "project"?',
      },
      expect.objectContaining({ message: expect.stringContaining("project") }),
    ]);
  });

  it("given a key written twice, when the release loads, then the problem points at the second one", async () => {
    const { root } = setUp({
      "apps/admin/shiplane.unit.yml": "module: web-app\nproject: a\nproject: b\n",
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({ file: "apps/admin/shiplane.unit.yml", line: 3 }),
    ]);
  });
});

describe("labelling the release pull request", () => {
  it("given prLabels in the config, when the release loads, then it keeps them in order", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'prLabels: ["type: chore", "release"],\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.prLabels).toEqual(["type: chore", "release"]);
  });

  it("given no prLabels, when the release loads, then the release PR has none", async () => {
    const { root } = setUp({});

    const release = await load(root);

    expect(release).not.toHaveProperty("prLabels");
  });

  it("given prLabels that are not names, when the release loads, then it fails saying what they must be", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'prLabels: "type: chore",\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        file: "shiplane.config.ts",
        message: 'it did not load: prLabels is a list of label names, such as ["type: chore"]',
      }),
    ]);
  });
});

describe("what the builds run on", () => {
  const withRuntime = (runtime: string) =>
    MODULE_CONFIG.replace("  defineRelease,", "  defineRelease,\n  nodeRuntime,").replace(
      "modules: [",
      `runtime: ${runtime},\n  modules: [`,
    );

  it("given no runtime, when the release loads, then it leaves the default to the run", async () => {
    const { root } = setUp({});

    const release = await load(root);

    expect(release).not.toHaveProperty("runtime");
  });

  it("given a runtime with folders of its own, when the release loads, then they come before the version managers", async () => {
    const { root } = setUp({
      "shiplane.config.ts": withRuntime('nodeRuntime({ versions: ["~/tools/node/*"] })'),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.runtime?.name).toBe("Node.js");
    expect(release.runtime?.installs[0]).toBe("~/tools/node/*");
    expect(release.runtime?.installs).toContain("$NVM_DIR/versions/node/*/bin");
  });

  it("given a runtime that never switches, when the release loads, then it has no folders to look in", async () => {
    const { root } = setUp({
      "shiplane.config.ts": withRuntime("nodeRuntime({ versions: false })"),
    });

    const release = await load(root);

    expect(release.runtime?.installs).toEqual([]);
  });

  it("given a versions folder with no *, when the release loads, then it fails saying what it must be", async () => {
    const { root } = setUp({
      "shiplane.config.ts": withRuntime('nodeRuntime({ versions: ["~/tools/node"] })'),
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        message:
          'it did not load: nodeRuntime versions are folders with one * for the version, such as "~/tools/node/*"',
      }),
    ]);
  });

  it("given a runtime that is not a runtime adapter, when the release loads, then it fails saying what they must be", async () => {
    const { root } = setUp({ "shiplane.config.ts": withRuntime('"node"') });

    const release = await load(root);

    expect(release.problems).toEqual([
      expect.objectContaining({
        message: "it did not load: runtime is one runtime adapter, such as nodeRuntime()",
      }),
    ]);
  });
});

describe("preparing each unit before it ships", () => {
  it("given a prepare naming {unit} and {dir}, when the release loads, then it keeps it as written", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'prepare: "pnpm --filter {unit} build && ls {dir}",\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.prepare).toBe("pnpm --filter {unit} build && ls {dir}");
  });

  it("given no prepare, when the release loads, then there is none", async () => {
    const { root } = setUp({});

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release).not.toHaveProperty("prepare");
  });

  it("given a prepare naming a placeholder it does not know, when the release loads, then it fails naming it", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'prepare: "make {app} {unit}",\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      {
        file: "shiplane.config.ts",
        message: "it did not load: unknown placeholder {app} in prepare",
      },
    ]);
  });

  it("given a prepare that is not text, when the release loads, then it says it is a shell command", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace("modules: [", "prepare: 1,\n  modules: ["),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toBe(
      'it did not load: prepare is a shell command, such as "pnpm --filter {unit} build"',
    );
  });
});

describe("saying how apps deploy and packages publish", () => {
  const configured = (line: string) => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "shiplane.config.ts": MODULE_CONFIG.replace(
        / {2}deployApps: .*\n/,
        (own) => (line.startsWith("deployApps") ? "" : own) + `  ${line},\n`,
      ),
    });
    return load(workspace.root);
  };

  it.each([
    [
      'deployApps: { promote: [{ from: "preview", to: "production" }] }',
      { appFlow: { path: ["preview", "production"], users: "production" } },
    ],
    [
      'deployApps: { promote: [{ to: "production" }] }',
      { appFlow: { path: ["production"], users: "production" } },
    ],
    [
      'deployApps: { promote: [{ from: "preview" }] }',
      { appFlow: { path: ["preview"], users: null } },
    ],
    [
      'publishPackages: { channels: ["nightly", "alpha", "beta", "rc", "latest"], onBranch: "snapshot" }',
      { channels: ["nightly", "alpha", "beta", "rc", "latest"], onBranch: "snapshot" },
    ],
    ["publishPackages: { onBranch: false }", { onBranch: false }],
    [
      'deployApps: { promote: [{ from: "preview", to: "production" }], onBranch: "preview" }',
      { deployOnBranch: "preview" },
    ],
  ])("given %s, when the release loads, then it keeps them in order", async (line, kept) => {
    const release = await configured(line);

    expect(release).toMatchObject(kept);
  });

  it.each([
    'deployApps: { promote: [{ from: "preview", to: "production" }], onBranch: undefined }',
    "publishPackages: { onBranch: undefined }",
  ])("given %s, when the release loads, then it is as if unset", async (line) => {
    const release = await configured(line);

    expect(release.problems).toEqual([]);
    expect(release).not.toHaveProperty("onBranch");
    expect(release).not.toHaveProperty("deployOnBranch");
  });

  it("given three environments, when the release loads, then it keeps their order, and a unit file written for others is refused", async () => {
    const release = await configured(
      'deployApps: { promote: [{ from: "dev", to: "review" }, { from: "review", to: "public" }] }',
    );

    expect(release.appFlow).toEqual({ path: ["dev", "review", "public"], users: "public" });
    expect(release.problems.map(({ file }) => file)).toContain("apps/api/shiplane.unit.yml");
  });

  it("given an app and no environment named, when the release loads, then it says what to add", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "shiplane.config.ts": MODULE_CONFIG.replace(/ {2}deployApps: .*\n/, ""),
    });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([
      {
        file: "shiplane.config.ts",
        message: "api deploys, and nothing says where",
        hint: expect.stringContaining("deployApps: { promote: [{ from:") as string,
      },
    ]);
  });

  it("given no app and no environment named, when the release loads, then a release is live at once", async () => {
    workspace = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(/ {2}deployApps: .*\n/, ""),
    });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.appFlow).toEqual({ path: ["latest"], users: null });
  });

  it.each([
    ["two, users last", '{ from: "trial", to: "store" }', 0],
    ["one, before any user", '{ from: "trial" }', 0],
    ["users at once", '{ to: "store" }', 1],
    ["three", '{ from: "trial", to: "review" }, { from: "review", to: "store" }', 1],
  ])(
    "given an app its own platform decides for and %s, when the release loads, then it is accepted or told",
    async (_, steps, problems) => {
      const decided = MODULE_CONFIG.replace(
        / {2}deployApps: .*\n/,
        `  deployApps: { promote: [${steps}] },\n`,
      ).replace(
        "backendService({ serverHosting: server })",
        '{ ...backendService({ serverHosting: server }), decidedBy: { platform: "Store", choice: "a or b", check: "x" } }',
      );
      workspace = setUp({
        "apps/api/shiplane.unit.yml": "module: backend-service\napp: api\nurl: https://api\n",
        "shiplane.config.ts": decided,
      });

      const release = await load(workspace.root);

      expect(release.problems.map(({ message }) => message)).toEqual(
        problems === 0 ? [] : [expect.stringContaining("needs two environments")],
      );
    },
  );

  it("given a typo in an environment's name, when the release loads, then the closest one is suggested", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT.replace(
        "  production: api-production",
        "  production: api\n  prevew: api",
      ),
    });

    const release = await load(workspace.root);

    expect(release.problems[0]).toMatchObject({
      message: 'unknown key "app.prevew" for backend-service',
      hint: 'did you mean "preview"?',
    });
  });

  it.each([
    [
      'deployApps: { promote: [{ from: "a", to: "b" }, { from: "c", to: "d" }] }',
      "the step from c must start where the one before it ends",
    ],
    [
      'deployApps: { promote: [{ from: "a", to: "b" }, { from: "b", to: "a" }] }',
      "an environment is named twice",
    ],
    [
      'deployApps: { promote: [{ from: "a" }, { from: "b", to: "c" }] }',
      "each names both from and to",
    ],
    ['deployApps: { promote: [{ from: "nightly" }] }', "nightly is a channel packages publish on"],
    ['deployApps: { promote: [{ from: "Not A Name" }] }', "deployApps takes promote"],
    ["deployApps: { promote: [{}] }", "each step names from, to, or both"],
    ["deployApps: { promote: [] }", "deployApps takes promote"],
    ['deployApps: { channels: ["latest"] }', "deployApps takes promote"],
    [
      'deployApps: { promote: [{ from: "preview", to: "production" }], onBranch: "production" }',
      "a branch never deploys there",
    ],
    ['deployApps: { onBranch: "elsewhere" }', "promote does not name it"],
    [
      'deployApps: { promote: [{ to: "production" }], onBranch: "preview" }',
      "promote does not name it",
    ],
    ['publishPackages: { channels: ["preview"] }', "preview is an environment apps deploy to"],
    ['publishPackages: { channels: ["snapshot"] }', "snapshot is what onBranch publishes"],
    ['publishPackages: { onBranch: "nightly" }', 'onBranch, "snapshot" or false'],
    ['publishPackages: { promote: ["latest"] }', "publishPackages takes channels, a list of names"],
  ])("given %s, when the release loads, then it says what is wrong", async (line, said) => {
    const release = await configured(line);

    expect(release.problems.map(({ message }) => message).join()).toContain(said);
  });
});
