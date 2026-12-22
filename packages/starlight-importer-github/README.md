# 🐙 @starlight-importer/github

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

**Publish a GitHub repository's docs as an Astro Starlight site: its Markdown docs and READMEs come
in, and every link that is not a page points at GitHub.** It is the GitHub source for
[`starlight-importer`](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer/README.md).

```sh
npm install --save-dev starlight-importer @starlight-importer/github
starlight-importer --source github --root ../my-repo --out src/content/docs --sidebar sidebar.json --base /docs
```

## 🗂️ What it reads

Two layouts, named as Shiplane names them. A repository with a `pnpm-workspace.yaml`, or
`workspaces` in its `package.json`, is a **workspace**; any other a **single** package. `layout`
says it outright.

**Workspace**: one docs folder per package.

| In the repository                                                          | On the site                                        |
| -------------------------------------------------------------------------- | -------------------------------------------------- |
| `docs/README.md`                                                           | The home page                                      |
| Each folder listed in `doc-compass.json`, else each one of `docs/`         | A sidebar group, named after the folder            |
| A listed folder whose pages all sit in subfolders, such as `docs/<skill>/` | One group per subfolder, led by its `README.md`    |
| `packages/<name>/README.md`                                                | That group's overview                              |
| Every `.md` in the folder, subfolders too                                  | A page; `README.md` becomes its folder's index     |
| `packages/<name>-<plugin>/README.md`                                       | `<name>/plugins/<plugin>/`, unless it is `private` |
| `packages/<name>/CHANGELOG.md`                                             | That group's changelog, in `changelogs`            |

**Single**: one package at the root, named by `name`, else by the root `package.json` (`@acme/tool`
is `tool`).

| In the repository                            | On the site                                |
| -------------------------------------------- | ------------------------------------------ |
| `docs/README.md`                             | The home page                              |
| `README.md`                                  | `<name>/`, the overview                    |
| Every other `.md` in `docs/`, subfolders too | `<name>/<page>/`, a folder becomes a group |
| `CHANGELOG.md`                               | Its changelog, in `changelogs`             |

## 🔗 Where links go

| A link to                    | Becomes                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| A page of the site           | Its site address, `#anchor` kept                           |
| A file                       | `https://github.com/<owner>/<repo>/blob/<ref>/<file>`      |
| A folder                     | `.../tree/<ref>/<folder>`                                  |
| An image                     | `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/…` |
| A page, as a full GitHub URL | Its site address                                           |
| "Edit page"                  | `.../edit/main/<file>`                                     |

`<owner>/<repo>` comes from the `repository` field of the root `package.json`, such as
`"repository": "github:owner/repo"`.

## 🧩 Options, from code

```ts
import { source } from "@starlight-importer/github";
import { importDocs } from "starlight-importer";

const imported = importDocs({ source: source({ root: ".", ref: "v1.2.0", repo: "owner/repo" }) });
```

| Option       | Default                                   | What it does                          |
| ------------ | ----------------------------------------- | ------------------------------------- |
| `root`       |                                           | The checkout to read                  |
| `ref`        | `main`                                    | What links to GitHub point at         |
| `repo`       | the root `package.json` field             | `owner/name`                          |
| `editBranch` | `main`                                    | Where "Edit page" opens a file        |
| `layout`     | `workspace` in a workspace, else `single` | How the repository is laid out        |
| `name`       | the root `package.json` name, unscoped    | A single package's folder on the site |

## 🧪 This repository's own check

`site/` is a plain Starlight site, with the same Starlight as arnaud-zg.github.io and
`starlight-links-validator`. From the repository root:

| Command           | Does                                                                  |
| ----------------- | --------------------------------------------------------------------- |
| `pnpm docs:dev`   | This repository's docs as a local site that follows every save        |
| `pnpm docs:check` | Imports them and builds the site: fails on a broken link or `#anchor` |

It is not published: npm gets `dist/` only.

## 📚 Documentation

| If you want to…                           | Read                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| learn the importer this source plugs into | 🌐 [starlight-importer](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer/README.md)  |
| see what changed in each release          | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/starlight-importer-github/CHANGELOG.md) |
