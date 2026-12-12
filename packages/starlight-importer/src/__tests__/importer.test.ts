import { posix } from "node:path";
import { describe, expect, it } from "vitest";

import type { DocPage, DocSource, SidebarGroup } from "..";
import { formatProblem, importDocs } from "..";

/**
 * A source kept in memory: `files` by path, and the pages it publishes. Its addresses read
 * `host:<kind>/<file><hash>`, so a test sees which one the importer asked for.
 */
const memory = (files: Record<string, string>, pages: DocPage[]): DocSource => {
  const folders = new Set(
    Object.keys(files).flatMap((file) =>
      file
        .split("/")
        .slice(0, -1)
        .map((_, i, parts) => parts.slice(0, i + 1).join("/")),
    ),
  );
  return {
    name: "memory",
    groups: () => [...new Set(pages.flatMap(({ group }) => (group ? [group] : [])))],
    pages: (only) => pages.filter(({ group }) => !only || !group || only.has(group)),
    read: (file) => files[file] ?? "",
    entry: (file) => (file in files ? "file" : folders.has(file) ? "folder" : undefined),
    list: (folder) =>
      Object.keys(files)
        .filter((file) => posix.dirname(file) === folder)
        .map((file) => posix.basename(file)),
    address: (file, as, hash) => `host:${as}/${file}${hash}`,
    editAddress: (file) => `host:edit/${file}`,
    pathOf: (url) => {
      const match = /^host:blob\/([^#]+)(#.*)?$/.exec(url);
      return match ? { file: match[1] ?? "", hash: match[2] ?? "" } : undefined;
    },
  };
};

const page = (file: string, out: string, group = "kit"): DocPage => ({
  file,
  out,
  group,
  kind: "page",
});

describe("importing a page", () => {
  it("given a page under the host's nav bar, when imported, then its title, summary and edit link lead and the nav bar is gone", () => {
    const { pages, problems } = importDocs({
      source: memory(
        {
          "docs/kit/how-to.md":
            "[Home](../../README.md) · **How-to**\n\n# 🛠️ How-to: `kit`\n\nDo one thing with **kit**.\n\n## Step\n",
        },
        [page("docs/kit/how-to.md", "kit/how-to.md")],
      ),
      base: "/docs",
    });

    expect(problems).toEqual([]);
    expect(pages.get("kit/how-to.md")).toBe(
      [
        "---",
        'title: "🛠️ How-to: kit"',
        'description: "Do one thing with kit."',
        'editUrl: "host:edit/docs/kit/how-to.md"',
        "---",
        "Do one thing with **kit**.",
        "",
        "## Step",
        "",
      ].join("\n"),
    );
  });

  it("given links to pages, files, folders, images and the host, when imported, then pages become site addresses and the source answers for the rest", () => {
    const { pages, problems } = importDocs({
      source: memory(
        {
          "README.md": "# Repo\n",
          "src/index.ts": "",
          "logo.png": "",
          "docs/kit/reference.md": "# Reference\n",
          "docs/kit/how-to.md": [
            "# How-to",
            "",
            "See [the options](./reference.md#options), [the",
            "repository](../../README.md), [its source](../../src/index.ts), [the folder](../../src/),",
            '![logo](../../logo.png), <a href="host:blob/docs/kit/reference.md#top">again</a>.',
          ].join("\n"),
        },
        [
          page("docs/kit/how-to.md", "kit/how-to.md"),
          page("docs/kit/reference.md", "kit/reference.md"),
        ],
      ),
      base: "/docs/",
    });

    expect(problems).toEqual([]);
    expect(pages.get("kit/how-to.md")).toContain(
      [
        "See [the options](/docs/kit/reference/#options), [the",
        "repository](host:file/README.md), [its source](host:file/src/index.ts), [the folder](host:folder/src),",
        '![logo](host:image/logo.png), <a href="/docs/kit/reference/#top">again</a>.',
      ].join("\n"),
    );
  });

  it("given links inside code, when imported, then the code is left exactly as written", () => {
    const body = "Run `[a](./missing.md)` here.\n\n```md\n[b](./also-missing.md)\n```\n";
    const { pages, problems } = importDocs({
      source: memory({ "docs/kit/how-to.md": `# How-to\n\n${body}` }, [
        page("docs/kit/how-to.md", "kit/how-to.md"),
      ]),
    });

    expect(problems).toEqual([]);
    expect(pages.get("kit/how-to.md")).toContain(body);
  });
});

describe("what stops a page", () => {
  it("given a link to a file that is not there, when imported, then the problem names the file's own line and the likely fix", () => {
    const { problems } = importDocs({
      source: memory(
        {
          "docs/kit/tutorial.md": "# Tutorial\n",
          "docs/kit/how-to.md": "nav\n\n# How-to\n\nFirst do the\n[tutorial](./tutorail.md).\n",
        },
        [page("docs/kit/how-to.md", "kit/how-to.md")],
      ),
    });

    expect(problems.map(formatProblem)).toEqual([
      "docs/kit/how-to.md:6  link ./tutorail.md leads to no file\n  did you mean ./tutorial.md?",
    ]);
  });

  it("given a page with no main heading, when imported, then it is a problem and the page is left out", () => {
    const { pages, problems } = importDocs({
      source: memory({ "docs/kit/how-to.md": "## Only a section\n" }, [
        page("docs/kit/how-to.md", "kit/how-to.md"),
      ]),
    });

    expect(problems.map(formatProblem)).toEqual([
      "docs/kit/how-to.md:1  no main heading (# Title) at the top\n  add one: it becomes the page title",
    ]);
    expect(pages.size).toBe(0);
  });

  it("given a group the source does not have, when imported, then it is a problem with the closest name", () => {
    const { problems } = importDocs({
      source: memory({ "docs/kit/how-to.md": "# How-to\n" }, [
        page("docs/kit/how-to.md", "kit/how-to.md"),
      ]),
      only: ["kti"],
    });

    expect(problems.map(formatProblem)).toEqual([
      "--only  memory has no docs named kti\n  did you mean kit?",
    ]);
  });
});

describe("the sidebar", () => {
  it("given a group's pages, when imported, then they come in reading order, folders and plugins last", () => {
    const files = {
      "kit.md": "# kit\n",
      "fly.md": "# @kit/fly\n",
      "explanation.md": "# 💡 Explanation: kit\n",
      "reference.md": "# 📖 Reference: kit\n",
      "how-to-ci.md": "# How-to: ci\n",
      "how-to.md": "# How-to: kit\n",
      "tutorial.md": "# Tutorial: kit\n",
      "decisions.md": "# Decisions\n",
      "adr.md": "# ADR-001: one\n",
    };
    const { sidebar } = importDocs({
      source: memory(files, [
        { file: "kit.md", out: "kit/index.md", group: "kit", kind: "overview" },
        page("explanation.md", "kit/explanation.md"),
        page("reference.md", "kit/reference.md"),
        page("how-to-ci.md", "kit/how-to-ci.md"),
        page("how-to.md", "kit/how-to.md"),
        page("tutorial.md", "kit/tutorial.md"),
        page("decisions.md", "kit/decisions/index.md"),
        page("adr.md", "kit/decisions/adr-001-one.md"),
        { file: "fly.md", out: "kit/plugins/fly.md", group: "kit", kind: "plugin" },
      ]),
    });

    expect(sidebar).toEqual<SidebarGroup[]>([
      {
        label: "kit",
        items: [
          { label: "Overview", slug: "kit" },
          { label: "Tutorial", slug: "kit/tutorial" },
          { label: "How-to", slug: "kit/how-to" },
          { label: "How-to: ci", slug: "kit/how-to-ci" },
          { label: "📖 Reference", slug: "kit/reference" },
          { label: "💡 Explanation", slug: "kit/explanation" },
          {
            label: "Decisions",
            items: [
              { label: "Decisions", slug: "kit/decisions" },
              { label: "ADR-001: one", slug: "kit/decisions/adr-001-one" },
            ],
          },
          { label: "Plugins", items: [{ label: "@kit/fly", slug: "kit/plugins/fly" }] },
        ],
      },
    ]);
  });
});
