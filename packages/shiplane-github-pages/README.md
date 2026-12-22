# 🔌 @shiplane/github-pages

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-github-pages/README.md"><code>@shiplane/github-pages</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/github-pages"><img src="https://img.shields.io/npm/v/@shiplane/github-pages.svg?label=npm" alt="@shiplane/github-pages npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/github-pages"><img src="https://img.shields.io/npm/dm/@shiplane/github-pages.svg?label=downloads" alt="@shiplane/github-pages npm downloads"></a></td></tr>
</table>

</div>

**Ship a static site to GitHub Pages with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): each
environment gets its own folder on one branch, and none removes another.** It fills shiplane's
**static hosting** port.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> MOD["webApp"]
    MOD --> GH["githubPagesStaticHosting()"]
    GH --> BUILD["build with BASE_PATH"]
    BUILD --> PRE["preview: /__preview/"]
    BUILD --> PRODUCTION["production: the rest of the branch"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/github-pages
```

Then, once, after the first ship: **Settings › Pages › Deploy from a branch**, `gh-pages`,
`/ (root)`.

## ⚙️ Configure

Give the adapter to `webApp`. From [`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { githubPagesStaticHosting } from "@shiplane/github-pages";
import { defineRelease, releaseFlow, webApp } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [webApp({ staticHosting: githubPagesStaticHosting() })],
});
```

Or in a `shiplane.yml`:

```yaml
modules:
  - use: web-app
    with:
      staticHosting: github-pages
```

## 📋 Unit file keys

In the site's `shiplane.unit.yml`, next to `module: web-app`. The same file in both modes.

| Key         | Default    | Means                                                                    |
| ----------- | ---------- | ------------------------------------------------------------------------ |
| `url`       | required   | The site's address; its path is given to the build as `BASE_PATH`        |
| `branch`    | `gh-pages` | The branch Pages serves                                                  |
| `dist`      | `dist`     | What the build writes, relative to the unit's folder                     |
| `domain`    |            | A custom domain, written as `CNAME`                                      |
| `env`       |            | Variables the build reads, each per environment                          |
| `variables` | `[]`       | Names the build reads from your shell or, on CI, from GitHub's variables |

Source: `GithubPagesOptions` in `src/github-pages-static-hosting.adapter.ts`.

## 🧪 Example

From [`examples/apps/site/shiplane.unit.yml`](./examples/apps/site/shiplane.unit.yml):

```yaml
module: web-app
url: https://acme.github.io/acme/
```

`pnpm shiplane --dry-run` in that repository prints what a release to preview would run:

```text
  site@1.0.0-preview.0 would ship to preview

  Plan  ·  preview  · nothing runs
  Order  1 site · Latest

  site@1.0.0-preview.0 → https://acme.github.io/acme/__preview/ (GitHub Pages)
    this machine
      BASE_PATH=/acme/__preview/ pnpm --filter=@acme/site run build
      sh -c [ -z "$GITHUB_ACTIONS" ] || { git config --global user.name "github-actions[bot]" && git config --global user.email "41898282+github-actions[bot]@users.noreply.github.com" && git config --global credential.https://github.com.helper "!gh auth git-credential"; } && { git ls-remote --exit-code --heads origin "$1" >/dev/null || git push origin "$(git commit-tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904 -m "start $1")":"refs/heads/$1"; } sh gh-pages
      npx --yes gh-pages@6.3.0 --dist=apps/site/dist --branch=gh-pages --message=site@1.0.0-preview.0 --dotfiles --nojekyll --dest=__preview
      sh -c [ -z "$GITHUB_ACTIONS" ] || gh api -X POST "repos/$GITHUB_REPOSITORY/pages/builds" --silent || echo "Pages was not asked to build: ship again, or build it from Settings > Pages"
      then record site@1.0.0-preview.0 on github-pages/preview, on GitHub
    GitHub Actions
      gh workflow run ship.yml --ref site@1.0.0-preview.0 -f units=site -f destination=github-pages/preview
```

## 📏 Rules

| Case                            | What happens                                                           |
| ------------------------------- | ---------------------------------------------------------------------- |
| Base path                       | Read `BASE_PATH` in the build, such as Astro's `base` or Vite's `base` |
| `.nojekyll`                     | Always written: a built site needs no Jekyll                           |
| `CNAME`                         | Kept when no `domain` is named                                         |
| The branch does not exist       | Created empty, so the source is never published                        |
| The branch holds the source     | Refused                                                                |
| Someone pushed at the same time | The push is refused, never forced: ship again                          |
| CI                              | Ships through shiplane's workflow, which then asks Pages to build      |

Preview is public, and shares production's origin.

## 🔑 Tools and sign-ins

On your machine, whatever lets `git push` reach the repository. On CI, the workflow's own token,
with `contents: write` and `pages: write`, which setup writes in `ship.yml`. `npx` fetches
[gh-pages](https://github.com/tschaub/gh-pages), pinned.

## 📚 Documentation

| If you want to…                                    | Read                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)      |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)  |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md) |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)  |
