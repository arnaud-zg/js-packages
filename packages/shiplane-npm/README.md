# 🔌 @shiplane/npm

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-npm/README.md"><code>@shiplane/npm</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/npm"><img src="https://img.shields.io/npm/v/@shiplane/npm.svg?label=npm" alt="@shiplane/npm npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/npm"><img src="https://img.shields.io/npm/dm/@shiplane/npm.svg?label=downloads" alt="@shiplane/npm npm downloads"></a></td></tr>
</table>

</div>

**Publish your packages to npm with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): each
release is packed with `pnpm pack`, then published and tagged with `npm publish` and
`npm dist-tag`.** It fills shiplane's **package registry** port.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> MOD["publishedPackage"]
    MOD --> NPM["npmPackageRegistry()"]
    NPM --> PUB["preview: npm publish under next"]
    PUB --> TAG["production: move latest to it"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/npm
```

## ⚙️ Configure

Give the adapter to `publishedPackage`. From
[`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import { defineRelease, publishedPackage, releaseFlow } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  releasePath: [{ name: "next", optional: true }, "production"],
  modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
});
```

## 📋 Unit file keys

In the package's `shiplane.unit.yml`, next to `module: published-package`.

| Key         | Default  | Means                                                                        |
| ----------- | -------- | ---------------------------------------------------------------------------- |
| `tag`       | `latest` | The npm tag users install from, moved by the last step                       |
| `access`    | `public` | Who can install it: `public` or `restricted`                                 |
| `publishAs` |          | The name it publishes under, when its workspace name is not a valid npm name |

Source: `NpmOptions` in `src/npm-package-registry.adapter.ts`.

Each step has an npm tag of its own name:

| Ship                | Version               | Install              |
| ------------------- | --------------------- | -------------------- |
| The last step       | `1.3.0`               | `npm i my-lib`       |
| An optional step    | `1.3.0-next.0`        | `npm i my-lib@next`  |
| `pnpm shiplane try` | `1.3.0-login.a1b2c3d` | `npm i my-lib@login` |

## 🛡️ Staged publishing (recommended)

```ts
publishedPackage({ packageRegistry: npmPackageRegistry({ staged: true }) });
```

Off by default. A release is uploaded with
[`npm stage publish`](https://docs.npmjs.com/staged-publishing) and is not installable until a
maintainer approves it with 2FA: on npmjs.com (Staged Packages), or `npm stage approve <stage-id>`
(npm 11.15 or later). While npm lists it as staged, the next run counts it as done (✓) and uploads
nothing. Its GitHub deployment is a success as soon as it is uploaded, described as
`Waits for you: approve …`. Once approved, `shiplane doctor` or the next ship records it as out;
`status` shows it out and changes nothing. With `watch: true`, the ship itself waits at the terminal
for up to ten minutes and marks it, whether it staged the version from this machine or from a CI
run. Refuse it instead and, from ten minutes after the upload, the next command marks the deployment
failed, with the reason `Refused on npm`, and offers the same version again; `doctor` lists each
version still waiting, with how long. When npm cannot list staged versions, as with a token signed
in by OIDC, shiplane asks you whether it was refused. Test versions still publish at once.

It needs Node 22.14, pnpm 10 (`pnpm pack --out`), and 2FA on your npm account; shiplane fetches a
recent npm with `npx`. A package npm never saw gets a public `0.0.0-stage` placeholder. The git tag
and the GitHub Release do not wait for the approval.

To close the direct route too, in each package's npm settings: require 2FA and disallow tokens. To
stage from GitHub Actions, trust your `ship.yml` for `npm stage publish` only; `shiplane doctor`
adds the `id-token: write` permission it needs.

## 🧪 Example

From [`examples/packages/toolkit/shiplane.unit.yml`](./examples/packages/toolkit/shiplane.unit.yml):

```yaml
module: published-package
```

`pnpm shiplane --dry-run` in that repository prints what a release to next would run:

```text
  toolkit@1.0.0-next.0 would ship to next

  Plan  ·  next  · nothing runs
  Order  1 toolkit · Latest

  toolkit@1.0.0-next.0 → @acme/toolkit on npm (next)
    this machine
      pnpm run --if-present prepublishOnly
      pnpm pack --out .shiplane-stage.tgz
      npm publish ./.shiplane-stage.tgz --access public --tag next
      then record toolkit@1.0.0-next.0 on npm/next, on GitHub
```

A ship asks npm first, so nothing publishes twice. When main moved past the tag, such as when a
staged version was refused and shipped again later, it publishes from a fresh checkout of the tag,
never main's newer code. `setup` offers this adapter for a public package with a `bin`, `exports` or
`main`.

Each publish is recorded on GitHub as a deployment, under `npm/<step>`, from this machine or from
CI.

## 🔑 Tools and sign-ins

| Tool  | Checked with | Fixed with  | In CI                                                                                                                                                                |
| ----- | ------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm` | `npm whoami` | `npm login` | GitHub Actions: npm trusted publishing only, no npm token; `npm whoami` is skipped, [npm is asked whether it trusts the workflow](#-npm-does-not-trust-the-workflow) |

Source: `requirements` in `src/npm-package-registry.adapter.ts`. `pnpm shiplane doctor` runs each
check and offers the fix.

## 🔐 npm does not trust the workflow

`Not signed in: npm trust for <package>`, or `ENEEDAUTH` from npm itself: npm does not let your
workflow publish that package. On your own machine, with 2FA on your npm account, run the command
shiplane prints for each package, then run the workflow again:

```sh
npx -y npm@^11.21.0 trust github <package> --file ship.yml --repo <owner>/<repo> \
  --allow-publish --allow-stage-publish -y
```

Already done? `npx -y npm@^11.21.0 trust list <package>` must show the same workflow file and
repository, and no environment, or the one the run uses. Remove a wrong entry with
`npx -y npm@^11.21.0 trust revoke <package> --id=<id>`, then add it again.

### First release of a package

npm trusts a workflow only for a package it already has, so a first release cannot come from the
runner. On GitHub Actions, shiplane asks npm before anything is written. A package npm does not
trust waits for a later run, with every package that needs it, and the rest ships. The run prints
one command. Run it on your own machine:

```sh
shiplane ship <unit> --channel npm/<step> --via local
```

It asks you to sign in to npm when you are not, builds, publishes or stages the package, then makes
npm trust your ship workflow for it. From then on, the workflow publishes it. Approve it on
npmjs.com when it was staged.

A package already on npm that the workflow cannot publish: the run prints the trust command above,
with its package, workflow and repository filled in. Run it once on your machine, then run the
workflow again.

The check runs on GitHub Actions only. There, npm trusted publishing is the only supported sign-in:
a job without `id-token: write`, or with only an npm token, stops and says so. A package of another
registry passes it. It cannot see whether publishing is allowed: when the publish still fails, check
the entry allows it.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)             |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)         |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)        |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)         |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-npm/CHANGELOG.md) |
