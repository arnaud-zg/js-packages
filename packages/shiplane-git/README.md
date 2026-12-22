# 🔌 @shiplane/git

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-git/README.md"><code>@shiplane/git</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/git"><img src="https://img.shields.io/npm/v/@shiplane/git.svg?label=npm" alt="@shiplane/git npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/git"><img src="https://img.shields.io/npm/dm/@shiplane/git.svg?label=downloads" alt="@shiplane/git npm downloads"></a></td></tr>
</table>

</div>

**Let [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)
version, tag and push through plain git: the release branch, the tags and every push go through the
git CLI.** It fills shiplane's **source control** port.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> FLOW["releaseFlow"]
    FLOW --> GIT["gitSourceControl()"]
    GIT --> LOCAL["git in this checkout"]
    GIT --> ORIGIN["origin: branches and tags"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/git
```

## ⚙️ Configure

Give the adapter to `releaseFlow`. From
[`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { defineRelease, internalTool, releaseFlow } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    // Releases start from trunk; the release commit is formatted like any other.
    sourceControl: gitSourceControl({
      main: "trunk",
      format: ["pnpm", "exec", "prettier", "--write", "--ignore-unknown"],
    }),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  modules: [internalTool()],
});
```

## 📋 Options

It fills a flow port, so unit files take no key from it. Its factory takes:

| Option        | Default           | Means                                                            |
| ------------- | ----------------- | ---------------------------------------------------------------- |
| `main`        | detected          | The branch releases start from: else `origin/HEAD`, main, master |
| `format`      |                   | A command run on a commit's files before it is made              |
| `retryDelays` | `[2_000, 10_000]` | Waits in ms before each new try of a push the network dropped    |

Source: `GitOptions` in `src/git-source-control.adapter.ts`.

## 🧪 Example

`pnpm shiplane status` in [`examples/`](./examples/shiplane.config.ts), on `trunk`, with its one
tool never tagged:

```text
Release path: production (users)

           production
  scripts  ·            1.0.0 waiting

Next: pnpm shiplane
```

Pushes skip the pre-push hooks (what a release pushes, main already checked) and retry when the
connection drops, never when it is refused. A tag is signed when your commits are
(`commit.gpgsign`), annotated otherwise. Offline, the last fetched `origin` still answers.

## 🔑 Tools and sign-ins

| Tool  | Checked with    |
| ----- | --------------- |
| `git` | `git --version` |

Source: `requirements` in `src/git-source-control.adapter.ts`; no fix is offered. Pushing needs your
own rights on `origin`.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)             |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)         |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)        |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)         |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-git/CHANGELOG.md) |
