# 🌐 starlight-importer

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22.12.0-339933?logo=node.js&logoColor=white" alt="Node >=22.12.0">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer/README.md"><code>starlight-importer</code></a></td><td><a href="https://www.npmjs.com/package/starlight-importer"><img src="https://img.shields.io/npm/v/starlight-importer.svg?label=npm" alt="starlight-importer npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=starlight-importer"><img src="https://img.shields.io/npm/dm/starlight-importer.svg?label=downloads" alt="starlight-importer npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/starlight-importer.svg" alt="starlight-importer maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer-github/README.md"><code>@starlight-importer/github</code></a></td><td><a href="https://www.npmjs.com/package/@starlight-importer/github"><img src="https://img.shields.io/npm/v/@starlight-importer/github.svg?label=npm" alt="@starlight-importer/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@starlight-importer/github"><img src="https://img.shields.io/npm/dm/@starlight-importer/github.svg?label=downloads" alt="@starlight-importer/github npm downloads"></a></td></tr>
</table>

</div>

**Put the docs you wrote for GitHub in an [Astro Starlight](https://starlight.astro.build) site
without rewriting them: links, page titles and the sidebar are made for you.**

Your docs read well on GitHub: relative `.md` links, a nav bar on top, a README per package. Put
them in an [Astro Starlight](https://starlight.astro.build) site and every link breaks, every page
needs a title in frontmatter, and the sidebar is yours to write. `starlight-importer` copies them
into Starlight as they are: the files stay written for GitHub, the site gets pages that work.

```text
$ starlight-importer --source github --out src/content/docs --sidebar sidebar.json --base /docs
docs: 61 pages from /work/my-repo, ready for Starlight
```

| In your docs                        | On the site                                               |
| ----------------------------------- | --------------------------------------------------------- |
| `# Title`, then a first paragraph   | `title` and `description` in frontmatter                  |
| The nav bar above the title         | Gone: Starlight draws its own navigation                  |
| `[Guide](./how-to.md#step)`         | `/docs/kit/how-to/#step`, also when the link wraps a line |
| A link to a file that is not a page | The file on the host, at the commit you import            |
| Code blocks and inline code         | Left exactly as written                                   |
| Every page                          | An "Edit page" link to its source file                    |
| The folders and READMEs             | One sidebar group each, in reading order, plugins last    |

A source package knows where the docs live and how the host addresses them:

| Source                                                                                                                          | Reads                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`@starlight-importer/github`](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer-github/README.md) | A GitHub repository laid out the doc-compass way: `doc-compass.json`, READMEs |

## 📦 Install

```sh
npm install --save-dev starlight-importer @starlight-importer/github
```

## 🚀 Use it

Run it before `astro build`, from the folder of your Starlight site:

```sh
starlight-importer --source github --root ../my-repo --out src/content/docs --sidebar sidebar.json --base /docs
```

Then read the sidebar in `astro.config.mjs`:

```js
import fs from "node:fs";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

const sidebar = JSON.parse(fs.readFileSync(new URL("./sidebar.json", import.meta.url), "utf8"));

export default defineConfig({
  base: "/docs",
  integrations: [starlight({ title: "Docs", sidebar })],
});
```

| Option      | Default | What it does                                                                   |
| ----------- | ------- | ------------------------------------------------------------------------------ |
| `--source`  |         | The source: `github` is `@starlight-importer/github`, or any package name      |
| `--out`     |         | Starlight's content folder. Only changed pages are written, stale ones removed |
| `--sidebar` |         | Where the sidebar goes, as JSON for Starlight's `sidebar` option               |
| `--root`    | `.`     | The checkout of the docs to import                                             |
| `--base`    | none    | Where the site serves the docs, such as `/docs`                                |
| `--only`    | all     | The groups to publish, comma-separated. Links to the others stay on the host   |
| `--ref`     | `main`  | The commit, tag or branch that links to the host point at                      |

## 🩺 When something needs fixing

Nothing is written while one page has a problem, and the command exits 1. Each problem names the
file, its line and the likely fix:

```text
docs/kit/how-to.md:63  link ./tutorail.md leads to no file
  did you mean ./tutorial.md?
```

A wrong `#anchor` passes here: add
[`starlight-links-validator`](https://github.com/HiDeoo/starlight-links-validator) to your site and
`astro build` catches it.

## 🧩 From code

```ts
import { source } from "@starlight-importer/github";
import { importDocs, writeImport } from "starlight-importer";

const imported = importDocs({ source: source({ root: "../my-repo" }), base: "/docs" });
if (imported.problems.length === 0) writeImport(imported, "src/content/docs", "sidebar.json");
```

A new source implements `DocSource` from this package, and exports it as `source`.

## 🗂️ Older versions and changelogs

A reader on an older release needs the docs of that release. Check out the repository at its tag and
import it again with `version`: the pages land beside the latest ones, under the version's folder.

```ts
const old = importDocs({
  source: source({ root: "../my-repo@0.3.2", ref: "kit@0.3.2" }),
  base: "/docs",
  only: ["kit"],
  version: { name: "v0.3", banner: 'You are reading v0.3. <a href="/docs/kit/">Latest</a>' },
});
```

| With `version`  | On the site                                             |
| --------------- | ------------------------------------------------------- |
| `kit/how-to.md` | `kit/v0.3/how-to.md`, its links kept inside `v0.3`      |
| The home page   | Left out: the latest one stays                          |
| Every page      | The `banner` on top, no "Edit page", left out of search |

Every import also returns `changelogs`: each group's changelog file, when the source names one and
it is there. `@starlight-importer/github` names the one Changesets writes beside each package. Hand
it to [`starlight-changelogs`](https://github.com/HiDeoo/starlight-changelogs) to show it on the
site.

`version` is for code only: the command imports the latest docs.

## 📚 Documentation

| If you want to…                      | Read                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| read the docs of a GitHub repository | 🐙 [@starlight-importer/github](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer-github/README.md) |
| see what changed in each release     | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer/CHANGELOG.md)                      |
