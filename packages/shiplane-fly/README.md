# 🔌 @shiplane/fly

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-fly/README.md"><code>@shiplane/fly</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/fly"><img src="https://img.shields.io/npm/v/@shiplane/fly.svg?label=npm" alt="@shiplane/fly npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/fly"><img src="https://img.shields.io/npm/dm/@shiplane/fly.svg?label=downloads" alt="@shiplane/fly npm downloads"></a></td></tr>
</table>

</div>

**Ship a backend to Fly.io with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): any app
with a Dockerfile goes out with `flyctl deploy`.** It fills shiplane's **server hosting** port.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> MOD["backendService"]
    MOD --> FLY["flyServerHosting()"]
    FLY --> CMD["flyctl deploy --remote-only"]
    CMD --> HOST["Fly.io app per environment"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/fly
```

## ⚙️ Configure

Give the adapter to `backendService`. From
[`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { flyServerHosting } from "@shiplane/fly";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { backendService, defineRelease, releaseFlow } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  releasePath: ["preview", "production"],
  modules: [backendService({ serverHosting: flyServerHosting() })],
});
```

## 📋 Unit file keys

In the app's `shiplane.unit.yml`, next to `module: backend-service`. A key marked per environment
also takes a map keyed by the steps of `releasePath`, and `try` for `shiplane try`.

| Key            | Default      | Means                                                                    |
| -------------- | ------------ | ------------------------------------------------------------------------ |
| `app`          | required     | The Fly app, per environment                                             |
| `config`       | `fly.toml`   | Its fly.toml, relative to the unit's folder, per environment             |
| `dockerfile`   | `Dockerfile` | Relative to the unit's folder; the image builds from the repository root |
| `url`          |              | Where it answers, for other units to read, per environment               |
| `buildSecrets` | `[]`         | Variables its image build reads as secrets, passed by name when set      |

`shiplane doctor` expects the ship workflow to pass each `buildSecrets` name, and never checks them
as sign-ins: a missing one is skipped. Source: `FlyOptions` in `src/fly-server-hosting.adapter.ts`.
`shiplane docs fly` prints the same.

## 🧪 Example

From [`examples/apps/api/shiplane.unit.yml`](./examples/apps/api/shiplane.unit.yml):

```yaml
module: backend-service
app:
  preview: acme-api-preview
  production: acme-api
config:
  preview: fly-preview.toml
  production: fly-production.toml
url:
  preview: https://api-preview.acme.dev
  production: https://api.acme.dev
```

`pnpm shiplane --dry-run` in that repository prints what a release to preview would run:

```text
  api@1.0.0-preview.0 would ship to preview

  Plan  ·  preview  · nothing runs
  Order  1 api · Latest

  api@1.0.0-preview.0 → acme-api-preview (Fly)
    this machine
      flyctl deploy --remote-only --app acme-api-preview --config apps/api/fly-preview.toml --dockerfile apps/api/Dockerfile
      then record api@1.0.0-preview.0 on fly/preview, on GitHub
    GitHub Actions
      gh workflow run ship.yml --ref api@1.0.0-preview.0 -f units=api -f destination=fly/preview
```

The deploy waits until Fly rolled it out, then records it. `setup` offers this adapter for a folder
with a `fly.toml` (or one `fly-<environment>.toml` each), and as a possibility for a folder with
only a Dockerfile.

## 🔑 Tools and sign-ins

| Tool     | Checked with         | Fixed with          | In CI           |
| -------- | -------------------- | ------------------- | --------------- |
| `flyctl` | `flyctl auth whoami` | `flyctl auth login` | `FLY_API_TOKEN` |

Source: `requirements` in `src/fly-server-hosting.adapter.ts`. `pnpm shiplane doctor` runs each
check and offers the fix.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)             |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)         |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)        |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)         |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-fly/CHANGELOG.md) |
