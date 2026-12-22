# 🚢 shiplane

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="9"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-changesets/README.md"><code>@shiplane/changesets</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/changesets"><img src="https://img.shields.io/npm/v/@shiplane/changesets.svg?label=npm" alt="@shiplane/changesets npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/changesets"><img src="https://img.shields.io/npm/dm/@shiplane/changesets.svg?label=downloads" alt="@shiplane/changesets npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-cloudflare-pages/README.md"><code>@shiplane/cloudflare-pages</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/cloudflare-pages"><img src="https://img.shields.io/npm/v/@shiplane/cloudflare-pages.svg?label=npm" alt="@shiplane/cloudflare-pages npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/cloudflare-pages"><img src="https://img.shields.io/npm/dm/@shiplane/cloudflare-pages.svg?label=downloads" alt="@shiplane/cloudflare-pages npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-eas/README.md"><code>@shiplane/eas</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/eas"><img src="https://img.shields.io/npm/v/@shiplane/eas.svg?label=npm" alt="@shiplane/eas npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/eas"><img src="https://img.shields.io/npm/dm/@shiplane/eas.svg?label=downloads" alt="@shiplane/eas npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-fly/README.md"><code>@shiplane/fly</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/fly"><img src="https://img.shields.io/npm/v/@shiplane/fly.svg?label=npm" alt="@shiplane/fly npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/fly"><img src="https://img.shields.io/npm/dm/@shiplane/fly.svg?label=downloads" alt="@shiplane/fly npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-git/README.md"><code>@shiplane/git</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/git"><img src="https://img.shields.io/npm/v/@shiplane/git.svg?label=npm" alt="@shiplane/git npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/git"><img src="https://img.shields.io/npm/dm/@shiplane/git.svg?label=downloads" alt="@shiplane/git npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github/README.md"><code>@shiplane/github</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/github"><img src="https://img.shields.io/npm/v/@shiplane/github.svg?label=npm" alt="@shiplane/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/github"><img src="https://img.shields.io/npm/dm/@shiplane/github.svg?label=downloads" alt="@shiplane/github npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github-pages/README.md"><code>@shiplane/github-pages</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/github-pages"><img src="https://img.shields.io/npm/v/@shiplane/github-pages.svg?label=npm" alt="@shiplane/github-pages npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/github-pages"><img src="https://img.shields.io/npm/dm/@shiplane/github-pages.svg?label=downloads" alt="@shiplane/github-pages npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-npm/README.md"><code>@shiplane/npm</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/npm"><img src="https://img.shields.io/npm/v/@shiplane/npm.svg?label=npm" alt="@shiplane/npm npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/npm"><img src="https://img.shields.io/npm/dm/@shiplane/npm.svg?label=downloads" alt="@shiplane/npm npm downloads"></a></td></tr>
</table>

</div>

**Release a whole workspace in one command: your API, your site, your mobile app and your npm
packages, each shipped in order.** Releasing by hand means remembering what changed, in which order
to ship it, and what each environment runs; shiplane remembers it for you.

- **One way to release**, for apps and packages: write your steps once, then run two commands.
- **Users get what was tested:** a release reaches them after the step before ran the same code, and
  a person types the step's name.
- **Nothing to remember:** it knows what each step runs and suggests the next move. Stopped halfway,
  run it again.
- **See it first:** `--dry-run` prints every command and runs none.
- **Your hosts, your names:** Fly, Cloudflare Pages, GitHub Pages, EAS, npm, or any deploy command.
  From your machine or GitHub Actions.

## 🛤️ One path, three commands

```ts
releasePath: ["staging", "production"],
```

The order is the flow, and the last step is where your users are.

```sh
pnpm shiplane            # pick what to ship and where: 1.3.0-staging.0
pnpm shiplane promote    # take what is ready to production: 1.3.0
pnpm shiplane try        # ship your branch for a while, before it is merged
```

`pnpm shiplane status` shows where everything is, and what to run next:

```text
Release path: staging → production (users)

       staging             production
  api  1.3.0-staging.1  ✓  1.2.0  ✓

Next: pnpm shiplane promote
```

Start with `pnpm shiplane setup`: it finds what ships, rehearses a release and writes the config.
Then
[choose your release path](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-release-path.md),
from packages that go straight to npm to apps tested in three steps.

## ⚙️ How it is built

You inject one adapter per port in `shiplane.config.ts`; the core talks to no host itself.

```mermaid
flowchart LR
    ADP["Adapters: a plugin or your own"] --> CFG["shiplane.config.ts"]
    CFG --> FLOW["releaseFlow: source control, code host, CI, versioning"]
    CFG --> MODS["Modules: server, static, mobile, package"]
    FLOW --> CORE["shiplane core: changes, versions, tags, order, undo"]
    MODS --> CORE
```

## 🔌 Ports

The core only knows these interfaces. Each one is filled by the adapter you give it.

| Port                | What it does                                   | Filled by                        |
| ------------------- | ---------------------------------------------- | -------------------------------- |
| Source control      | The history: tags, commits, branches, push     | `releaseFlow({ sourceControl })` |
| Code host           | Pull requests, release notes, deploy records   | `releaseFlow({ codeHost })`      |
| CI pipeline         | Dispatches the ship workflow, reads its runs   | `releaseFlow({ ciPipeline })`    |
| Versioning          | Pending changes, the next versions, changelogs | `releaseFlow({ versioning })`    |
| Server hosting      | Runs a service from a tag                      | `backendService(...)`            |
| Static hosting      | Serves a static build per step                 | `webApp(...)`                    |
| Mobile distribution | Ships a store build or an over-the-air update  | `mobileApp(...)`                 |
| Package registry    | Publishes a package under the step's npm tag   | `publishedPackage(...)`          |

Source: `src/ports/*.port.ts`.

## 🧩 Modules

A module is a kind of app. Each app's `shiplane.unit.yml` names its module.

| Module                                  | `module:`           | Takes                                          |
| --------------------------------------- | ------------------- | ---------------------------------------------- |
| `backendService({ serverHosting })`     | `backend-service`   | Server hosting                                 |
| `webApp({ staticHosting })`             | `web-app`           | Static hosting                                 |
| `mobileApp({ mobileDistribution })`     | `mobile-app`        | Mobile distribution                            |
| `publishedPackage({ packageRegistry })` | `published-package` | Package registry                               |
| `agentPlugin()`                         | `agent-plugin`      | Nothing: tagged, its agent manifests versioned |
| `internalTool()`                        | `internal-tool`     | Nothing: tagged only                           |

Source: `src/modules/`.

## 💉 Inject the adapters

From [`examples/repository/shiplane.config.ts`](./examples/repository/shiplane.config.ts):

```ts
// Each port gets an adapter; a module per kind of app takes the adapter that ships it.
import { commitsVersioning } from "@shiplane/changesets";
import { cloudflarePagesStaticHosting } from "@shiplane/cloudflare-pages";
import { easMobileDistribution } from "@shiplane/eas";
import { flyServerHosting } from "@shiplane/fly";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import {
  backendService,
  defineRelease,
  internalTool,
  mobileApp,
  publishedPackage,
  releaseFlow,
  webApp,
} from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: commitsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [
    backendService({ serverHosting: flyServerHosting() }),
    webApp({ staticHosting: cloudflarePagesStaticHosting() }),
    mobileApp({ mobileDistribution: easMobileDistribution() }),
    publishedPackage({ packageRegistry: npmPackageRegistry() }),
    internalTool(),
  ],
});
```

Swap any piece:

| Want                                                    | Use                                                                                                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| To write the changelog yourself                         | [`changesetsVersioning()`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-versions.md#choose-how-versions-are-bumped) |
| Any host with a deploy command                          | [`shellServerHosting()`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md#built-in-shellserverhosting)              |
| To release Claude Code, Codex, Cursor or Gemini plugins | [`agentPlugin()`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-versions.md#release-claude-code-plugins)             |
| To comment on each PR when it ships                     | [`releaseComments()`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-hosts.md#comment-on-what-shipped)                |
| Your own host                                           | [Write a plugin](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-hosts.md#write-a-plugin)                              |
| To ship from this machine, not Actions                  | [`--via local`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-ci.md#choose-github-actions-or-this-machine)           |
| A config in YAML, no TypeScript                         | [`shiplane.yml`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-yaml.md)                                              |
| A quieter terminal                                      | [`display: { mascot: false }`](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-terminal.md#turn-the-mascot-off)        |

`pnpm shiplane plugins` in that repository shows what got injected where:

```text
Flow in shiplane.config.ts

  sourceControl      git
  codeHost           github
  ciPipeline         github-actions
  versioning         commits

Modules, in release order

  backend-service    fly  app, config, dockerfile, url, buildSecrets
                     used by api
  web-app            cloudflare-pages  project, dist, build, branch, secretsIn, wrangler
                     used by site
  mobile-app         eas  versionFile, update, rollout
                     used by mobile
  published-package  npm  publishAs, access, tag
                     used by toolkit
  internal-tool      release-only  no options
                     used by cli

Features, after the ship

  none
```

The adapters come from separate packages:
**[the adapters you can inject](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)**.

## 📚 Documentation

| If you want to…                  | Read                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch     | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/tutorial.md)       |
| get a specific task done         | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)    |
| look up a command, field or rule | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)     |
| understand why it works this way | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/explanation.md) |
| inject an adapter, or write one  | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)         |
| see what changed in each release | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/CHANGELOG.md) |
