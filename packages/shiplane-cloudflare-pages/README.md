# 🔌 @shiplane/cloudflare-pages

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-cloudflare-pages/README.md"><code>@shiplane/cloudflare-pages</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/cloudflare-pages"><img src="https://img.shields.io/npm/v/@shiplane/cloudflare-pages.svg?label=npm" alt="@shiplane/cloudflare-pages npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/cloudflare-pages"><img src="https://img.shields.io/npm/dm/@shiplane/cloudflare-pages.svg?label=downloads" alt="@shiplane/cloudflare-pages npm downloads"></a></td></tr>
</table>

</div>

**Ship a static site to Cloudflare Pages with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): each
release builds against its environment, then uploads with wrangler.** It fills shiplane's **static
hosting** port.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> MOD["webApp"]
    MOD --> CF["cloudflarePagesStaticHosting()"]
    CF --> BUILD["build with the environment's variables"]
    BUILD --> UP["wrangler pages deploy"]
    UP --> HOST["Pages branch per environment"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/cloudflare-pages
```

## ⚙️ Configure

Give the adapter to `webApp`. From [`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { cloudflarePagesStaticHosting } from "@shiplane/cloudflare-pages";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { defineRelease, releaseFlow, webApp } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
});
```

## 📋 Unit file keys

In the app's `shiplane.unit.yml`, next to `module: web-app`.

| Key             | Default                                             | Means                                                                                                 |
| --------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `project`       | required                                            | The Cloudflare Pages project                                                                          |
| `dist`          | `dist`                                              | What the build writes, relative to the unit's folder                                                  |
| `build.command` | `pnpm turbo run build --filter=<package>`           | The build, run from the root, as a list                                                               |
| `build.env`     |                                                     | Variables the build reads, each per environment                                                       |
| `branch`        | `main` where users are, else the environment's name | The Pages branch, per environment                                                                     |
| `secretsIn`     |                                                     | The Cloudflare environment holding its secrets, per environment; needed to check them before a deploy |
| `wrangler`      | `wrangler@4.141.0`                                  | The wrangler npx runs, pinned                                                                         |

Source: `PagesOptions` in `src/cloudflare-pages-static-hosting.adapter.ts`.

## 🧪 Example

From [`examples/apps/site/shiplane.unit.yml`](./examples/apps/site/shiplane.unit.yml):

```yaml
module: web-app
project: acme-site
build:
  env:
    PUBLIC_API_URL:
      preview: https://api-preview.acme.dev
      production: https://api.acme.dev
```

`pnpm shiplane --dry-run` in that repository prints what a release to preview would run:

```text
  site@1.0.0-preview.0 would ship to preview

  Plan  ·  preview  · nothing runs
  Order  1 site · Latest

  site@1.0.0-preview.0 → acme-site on Pages (preview)
    this machine
      PUBLIC_API_URL=https://api-preview.acme.dev pnpm turbo run build --filter=@acme/site
      npx --yes wrangler@4.141.0 pages deploy apps/site/dist --project-name=acme-site --branch=preview --commit-hash=fb0c6ff5d9eb5a8ebd4a18b3387d0e0cc4a61820 --commit-message=site@1.0.0-preview.0
      then record site@1.0.0-preview.0 on cloudflare-pages/preview, on GitHub
    GitHub Actions
      gh workflow run ship.yml --ref site@1.0.0-preview.0 -f units=site -f destination=cloudflare-pages/preview
```

The upload is the deploy: it returns in seconds. `setup` offers this adapter for a folder with a
`wrangler.toml` or `wrangler.json(c)`, and for an Astro, Next, Nuxt, Svelte or Vite site.

## 🔑 Tools and sign-ins

| Tool       | Checked with                        | Fixed with                         | In CI                                           |
| ---------- | ----------------------------------- | ---------------------------------- | ----------------------------------------------- |
| `wrangler` | `npx --yes wrangler@4.141.0 whoami` | `npx --yes wrangler@4.141.0 login` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |

Source: `requirements` in `src/cloudflare-pages-static-hosting.adapter.ts`; the version follows
`wrangler`. `pnpm shiplane doctor` runs each check and offers the fix.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)                          |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)                      |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)                     |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)                      |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-cloudflare-pages/CHANGELOG.md) |
