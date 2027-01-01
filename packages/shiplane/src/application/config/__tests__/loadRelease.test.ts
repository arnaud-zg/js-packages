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

  it("given a unit file with a name, when the release loads, then it is the unit's name, and its settings are untouched", async () => {
    workspace = setUp({ "apps/api/shiplane.unit.yml": `name: backend\n${SERVER_UNIT}` });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.units.map(({ name, dir }) => ({ name, dir }))).toEqual([
      { name: "backend", dir: "apps/api" },
    ]);
    expect(release.units[0]?.options).not.toHaveProperty("name");
  });

  it("given a name another unit's folder has, when the release loads, then it is refused and both are said", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": `name: admin\n${SERVER_UNIT}`,
      "apps/admin/shiplane.unit.yml": ADMIN_UNIT,
    });

    const { problems } = await load(workspace.root);

    expect(problems).toContainEqual(
      expect.objectContaining({ message: 'two units are both named "admin"' }),
    );
  });

  it.each(["my app", "web@1", "a,b"])(
    "given the name %s, which a command could not take, when the release loads, then it is refused",
    async (name) => {
      workspace = setUp({ "apps/api/shiplane.unit.yml": `name: "${name}"\n${SERVER_UNIT}` });

      const { problems } = await load(workspace.root);

      expect(problems[0]?.message).toContain("letters, digits, dots, dashes and underscores");
    },
  );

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

describe("whether a release cleans the tries", () => {
  const withCleanTries = (value: string) =>
    MODULE_CONFIG.replace("modules: [", `cleanTries: ${value},\n  modules: [`);

  it("given cleanTries: false, when the release loads, then it keeps it", async () => {
    const { root } = setUp({ "shiplane.config.ts": withCleanTries("false") });

    const release = await load(root);

    expect(release.problems).toEqual([]);
    expect(release.cleanTries).toBe(false);
  });

  it("given cleanTries: a step's name, when the release loads, then it says what it takes", async () => {
    const { root } = setUp({ "shiplane.config.ts": withCleanTries('"preview"') });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain("cleanTries is true");
  });
});

describe("the part of a branch that names its try", () => {
  const withTryName = (value: string) =>
    MODULE_CONFIG.replace("modules: [", `tryName: ${value},\n  modules: [`);

  it("given a preset, when the release loads, then it keeps it", async () => {
    const { root } = setUp({ "shiplane.config.ts": withTryName('"full-branch"') });

    expect((await load(root)).tryName).toBe("full-branch");
  });

  it("given a function, when the release loads, then it keeps it", async () => {
    const { root } = setUp({ "shiplane.config.ts": withTryName("(branch) => branch.slice(0, 4)") });

    const { tryName, problems } = await load(root);

    expect(problems).toEqual([]);
    expect(typeof tryName === "function" && tryName("sprint")).toBe("spri");
  });

  it("given an unknown preset, when the release loads, then it lists what it takes", async () => {
    const { root } = setUp({ "shiplane.config.ts": withTryName('"sprint"') });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain(
      'tryName is "end-of-branch", "full-branch", or a function',
    );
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
    expect(release.runtime?.installs).toContain("${NVM_DIR:-~/.nvm}/versions/node/*/bin");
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

describe("a config that names no step, or not enough of them", () => {
  const PATH = '  releasePath: ["preview", "production"],\n';

  it("given an app and no step named, when the release loads, then it says what to add", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "shiplane.config.ts": MODULE_CONFIG.replace(PATH, ""),
    });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([
      {
        file: "shiplane.config.ts",
        message: "api deploys, and nothing says where",
        hint: expect.stringContaining('releasePath: ["<first>"') as string,
      },
    ]);
  });

  it("given no app and no step named, when the release loads, then it goes straight to production, where users are", async () => {
    workspace = setUp({ "shiplane.config.ts": MODULE_CONFIG.replace(PATH, "") });

    const release = await load(workspace.root);

    expect(release.problems).toEqual([]);
    expect(release.appFlow).toEqual({ path: ["production"], users: "production" });
  });

  it("given three steps, when the release loads, then a unit file written for others is refused", async () => {
    workspace = setUp({
      "apps/api/shiplane.unit.yml": SERVER_UNIT,
      "shiplane.config.ts": MODULE_CONFIG.replace(
        PATH,
        '  releasePath: ["dev", "review", "public"],\n',
      ),
    });

    const release = await load(workspace.root);

    expect(release.problems.map(({ file }) => file)).toContain("apps/api/shiplane.unit.yml");
  });

  it.each([
    ["two", '["trial", "store"]', 0],
    ["users at once", '["store"]', 1],
    ["three", '["trial", "review", "store"]', 1],
  ])(
    "given an app its own platform decides for and %s, when the release loads, then it is accepted or told",
    async (_, steps, problems) => {
      const decided = MODULE_CONFIG.replace(PATH, `  releasePath: ${steps},\n`).replace(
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

  it("given a typo in a step's name, when the release loads, then the closest one is suggested", async () => {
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
});

describe("a config from before releasePath", () => {
  it.each([
    [
      'deployApps: { promote: [{ from: "staging", to: "production" }], onBranch: "staging" }',
      'deployApps is now releasePath. Write: releasePath: ["staging", "production"]',
    ],
    [
      'deployApps: { promote: [{ from: "dev", to: "staging" }, { from: "staging", to: "live" }] }',
      'deployApps is now releasePath. Write: releasePath: ["dev", "staging", "live"]',
    ],
    [
      'publishPackages: { channels: ["beta", "rc", "latest"], onBranch: "snapshot" }',
      'publishPackages is now releasePath. Write: releasePath: [{ name: "beta", optional: true }, { name: "rc", optional: true }, "production"]',
    ],
    [
      "publishPackages: { onBranch: false }",
      'publishPackages is now releasePath. Write: releasePath: ["production"]',
    ],
    [
      'testRelease: { main: "nightly" }',
      'testRelease is now releasePath. Write: releasePath: ["production"]',
    ],
    [
      'testComment: "Try it"',
      "testComment is gone: shiplane try writes its own comment, remove it",
    ],
  ])("given %s, when the release loads, then it shows what to write", async (line, said) => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        'releasePath: ["preview", "production"]',
        () => line,
      ),
    });

    const release = await load(root);

    expect(release.problems).toEqual([
      { file: "shiplane.config.ts", message: `it did not load: ${said}` },
    ]);
  });

  it("given an old key beside releasePath, when the release loads, then it says to remove it", async () => {
    const { root } = setUp({
      "shiplane.config.ts": MODULE_CONFIG.replace(
        "modules: [",
        'publishPackages: { channels: ["beta", "latest"] },\n  modules: [',
      ),
    });

    const release = await load(root);

    expect(release.problems[0]?.message).toContain(
      "publishPackages is now releasePath: remove publishPackages",
    );
  });
});

describe("a config from when autoMerge merged the release pull request", () => {
  it.each(["autoMerge: true", "autoMerge: false"])(
    "given %s in the flow, when the release loads, then it says to use autoRelease on a step",
    async (key) => {
      const { root } = setUp({
        "shiplane.config.ts": MODULE_CONFIG.replace(
          "const flow = releaseFlow({",
          `const flow = releaseFlow({ ${key},`,
        ),
      });

      const release = await load(root);

      expect(release.problems[0]?.message).toContain(
        "flow.autoMerge is now autoRelease, on a step of releasePath: remove autoMerge",
      );
    },
  );
});
