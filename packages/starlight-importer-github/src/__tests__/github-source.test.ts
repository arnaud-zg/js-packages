import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatProblem, importDocs } from "starlight-importer";
import { afterEach, describe, expect, it } from "vitest";

import { source } from "..";

let root: string | undefined;
afterEach(() => root && fs.rmSync(root, { recursive: true, force: true }));

/** A checkout in a temporary folder holding exactly `{ path: text }`. */
const checkout = (files: Record<string, string>) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "starlight-importer-github-"));
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
};

/** A workspace checkout, laid out the doc-compass way, with `files` added. */
const repository = (files: Record<string, string>) =>
  checkout({
    "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
    "package.json": JSON.stringify({
      repository: { type: "git", url: "git+https://github.com/acme/tools.git" },
    }),
    "doc-compass.json": JSON.stringify({
      docs: [{ folder: "docs/kit" }, { folder: "docs/other" }],
    }),
    "docs/README.md": "# Docs\n\nEvery package.\n",
    "packages/kit/package.json": JSON.stringify({ name: "kit" }),
    "packages/other/package.json": JSON.stringify({ name: "other" }),
    ...files,
  });

describe("a repository's docs on GitHub", () => {
  it("given links of every kind, when imported at a commit, then pages become site addresses and the rest points at GitHub at that commit", () => {
    const { pages, problems } = importDocs({
      source: source({
        root: repository({
          "README.md": "# Repo\n",
          "packages/kit/README.md": "# kit\n",
          "packages/kit/src/index.ts": "",
          "packages/kit/logo.png": "",
          "docs/kit/reference.md": "# Reference\n\n## Options\n",
          "docs/kit/how-to.md": [
            "# How-to",
            "",
            "See [the options](./reference.md#options), the [package](../../packages/kit/README.md),",
            "the [repository](../../README.md), [its source](../../packages/kit/src/index.ts), [the",
            "folder](../../packages/kit/), ![logo](../../packages/kit/logo.png), and",
            '<a href="https://github.com/acme/tools/blob/main/docs/kit/reference.md">again</a>.',
          ].join("\n"),
        }),
        ref: "abc123",
      }),
      base: "/tools",
    });

    expect(problems).toEqual([]);
    const blob = "https://github.com/acme/tools/blob/abc123";
    const page = pages.get("kit/how-to.md");
    expect(page).toContain('editUrl: "https://github.com/acme/tools/edit/main/docs/kit/how-to.md"');
    expect(page).toContain(
      [
        "See [the options](/tools/kit/reference/#options), the [package](/tools/kit/),",
        `the [repository](${blob}/README.md), [its source](${blob}/packages/kit/src/index.ts), [the`,
        "folder](https://github.com/acme/tools/tree/abc123/packages/kit), ![logo](https://raw.githubusercontent.com/acme/tools/abc123/packages/kit/logo.png), and",
        '<a href="/tools/kit/reference/">again</a>.',
      ].join("\n"),
    );
  });

  it("given a package with a published plugin and a private one, when imported, then only the published plugin is a page", () => {
    const { pages } = importDocs({
      source: source({
        root: repository({
          "docs/kit/how-to.md": "# How-to\n\nRead [other's guide](../other/how-to.md).\n",
          "docs/other/how-to.md": "# How-to\n",
          "packages/kit/README.md": "# kit\n",
          "packages/kit-fly/README.md": "# kit-fly\n",
          "packages/kit-fly/package.json": JSON.stringify({ name: "@kit/fly" }),
          "packages/kit-internal/README.md": "# kit-internal\n",
          "packages/kit-internal/package.json": JSON.stringify({ name: "@kit/x", private: true }),
        }),
      }),
      only: ["kit"],
    });

    expect([...pages.keys()].sort()).toEqual([
      "index.md",
      "kit/how-to.md",
      "kit/index.md",
      "kit/plugins/fly.md",
    ]);
    expect(pages.get("kit/how-to.md")).toContain(
      "(https://github.com/acme/tools/blob/main/docs/other/how-to.md)",
    );
  });

  it("given a root package.json with no GitHub repository, when the source starts, then it says what to add", () => {
    const checkout = repository({ "package.json": "{}" });

    expect(() => source({ root: checkout })).toThrow(/no GitHub repository field/);
    expect(source({ root: checkout, repo: "acme/tools" }).name).toBe("github");
  });
});

describe("a repository with one package, or a workspace", () => {
  const single = {
    "package.json": JSON.stringify({ name: "@acme/tool", repository: "github:acme/tool" }),
    "README.md": "# tool\n\nDoes one thing. See the [how-to](./docs/how-to.md).\n",
    "docs/how-to.md":
      "# How-to\n\nBack to the [README](../README.md) or [the code](../src/index.ts).\n",
    "docs/guides/deploy.md": "# Deploy\n",
    "src/index.ts": "",
  };

  it("given no workspace, when imported, then the README leads and every docs page follows under the package's name", () => {
    const { pages, sidebar, problems } = importDocs({
      source: source({ root: checkout(single) }),
      base: "/packages",
    });

    expect(problems).toEqual([]);
    expect([...pages.keys()].sort()).toEqual([
      "tool/guides/deploy.md",
      "tool/how-to.md",
      "tool/index.md",
    ]);
    expect(pages.get("tool/index.md")).toContain("[how-to](/packages/tool/how-to/)");
    expect(pages.get("tool/how-to.md")).toContain(
      "[README](/packages/tool/) or [the code](https://github.com/acme/tool/blob/main/src/index.ts)",
    );
    expect(sidebar).toEqual([
      {
        label: "tool",
        items: [
          { label: "Overview", slug: "tool" },
          { label: "How-to", slug: "tool/how-to" },
          { label: "Guides", items: [{ label: "Deploy", slug: "tool/guides/deploy" }] },
        ],
      },
    ]);
  });

  it("given a layout and a name, when imported, then they win over what the checkout suggests", () => {
    const { pages } = importDocs({
      source: source({
        root: checkout({ ...single, "pnpm-workspace.yaml": "packages: []\n" }),
        layout: "single",
        name: "acme-tool",
      }),
    });

    expect([...pages.keys()]).toContain("acme-tool/index.md");
  });

  it("given a workspace without doc-compass.json, when imported, then each folder of docs is a package", () => {
    const { pages, problems } = importDocs({
      source: source({
        root: checkout({
          "package.json": JSON.stringify({
            repository: "github:acme/tools",
            workspaces: ["packages/*"],
          }),
          "docs/kit/how-to.md": "# How-to\n",
          "packages/kit/README.md": "# kit\n",
        }),
      }),
    });

    expect(problems).toEqual([]);
    expect([...pages.keys()].sort()).toEqual(["kit/how-to.md", "kit/index.md"]);
  });
});

describe("a doc-compass.json listing a folder of folders", () => {
  it("given a folder whose pages live in one subfolder each, when imported, then each subfolder is a group led by its README", () => {
    const { pages, sidebar, problems } = importDocs({
      source: source({
        root: checkout({
          "package.json": JSON.stringify({ repository: "github:acme/skills" }),
          "pnpm-workspace.yaml": "packages: []\n",
          "doc-compass.json": JSON.stringify({
            docs: ["docs", { folder: "plugins/acme/docs", index: "../README.md" }],
          }),
          "docs/README.md": "# Docs\n\nEvery skill.\n",
          "docs/how-to.md":
            "# Write a skill\n\nSee [audit](../plugins/acme/docs/audit/how-to.md).\n",
          "plugins/acme/docs/README.md": "# Skills\n",
          "plugins/acme/docs/audit/README.md": "# audit\n\nAudits a plan.\n",
          "plugins/acme/docs/audit/how-to.md": "# How-to\n",
          "plugins/acme/docs/ship/README.md": "# ship\n",
        }),
      }),
      base: "/skills",
    });

    expect(problems).toEqual([]);
    expect([...pages.keys()].sort()).toEqual([
      "audit/how-to.md",
      "audit/index.md",
      "docs/how-to.md",
      "index.md",
      "ship/index.md",
    ]);
    expect(pages.get("docs/how-to.md")).toContain("[audit](/skills/audit/how-to/)");
    expect(sidebar.map(({ label }) => label)).toEqual(["docs", "audit", "ship"]);
  });
});

describe("a package's changelog", () => {
  it("given a workspace where Changesets wrote one package's changelog, when imported, then that package's changelog is found beside its package.json", () => {
    const { changelogs } = importDocs({
      source: source({
        root: repository({
          "docs/kit/how-to.md": "# How-to\n",
          "docs/other/how-to.md": "# How-to\n",
          "packages/kit/CHANGELOG.md": "# kit\n\n## 0.2.0\n",
        }),
      }),
    });

    expect(changelogs).toEqual(new Map([["kit", "packages/kit/CHANGELOG.md"]]));
  });

  it("given a single package with a changelog at the root, when imported, then the root changelog is its own", () => {
    const { changelogs } = importDocs({
      source: source({
        root: checkout({
          "package.json": JSON.stringify({ name: "@acme/tool", repository: "github:acme/tool" }),
          "README.md": "# tool\n",
          "docs/how-to.md": "# How-to\n",
          "CHANGELOG.md": "# @acme/tool\n\n## 1.0.0\n",
        }),
      }),
    });

    expect(changelogs).toEqual(new Map([["tool", "CHANGELOG.md"]]));
  });
});

describe("this repository's own docs", () => {
  it("given every docs folder and README, when imported, then nothing stops a page", () => {
    const { pages, problems } = importDocs({
      source: source({ root: path.resolve(import.meta.dirname, "../../../..") }),
      base: "/js-packages",
    });

    expect(problems.map(formatProblem)).toEqual([]);
    expect(pages.size).toBeGreaterThan(50);
  });
});
