import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatProblem, importDocs } from "starlight-importer";
import { afterEach, describe, expect, it } from "vitest";

import { source } from "..";

let root: string | undefined;
afterEach(() => root && fs.rmSync(root, { recursive: true, force: true }));

/** A repository checkout in a temporary folder, from `{ path: text }`. */
const repository = (files: Record<string, string>) => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "starlight-importer-github-"));
  const all: Record<string, string> = {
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
  };
  for (const [file, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
};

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
