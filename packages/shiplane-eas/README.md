# 🔌 @shiplane/eas

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-eas/README.md"><code>@shiplane/eas</code></a></td><td><a href="https://www.npmjs.com/package/@shiplane/eas"><img src="https://img.shields.io/npm/v/@shiplane/eas.svg?label=npm" alt="@shiplane/eas npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@shiplane/eas"><img src="https://img.shields.io/npm/dm/@shiplane/eas.svg?label=downloads" alt="@shiplane/eas npm downloads"></a></td></tr>
</table>

</div>

**Ship an Expo app with
[shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md): each
release is a store build or an over-the-air update, picked from the native fingerprint.** It fills
shiplane's **mobile distribution** port, through EAS.

```mermaid
flowchart LR
    CFG["shiplane.config.ts"] --> MOD["mobileApp"]
    MOD --> EAS["easMobileDistribution()"]
    EAS --> Q["Did the native layer change?"]
    Q -->|"yes"| BUILD["eas build, submitted to the stores"]
    Q -->|"no"| UPDATE["your update script, over the air"]
```

## ⚡ Install

```sh
pnpm add -D shiplane @shiplane/eas
```

## ⚙️ Configure

Give the adapter to `mobileApp`. From
[`examples/shiplane.config.ts`](./examples/shiplane.config.ts):

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { easMobileDistribution } from "@shiplane/eas";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { defineRelease, mobileApp, releaseFlow } from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  deployApps: { promote: [{ from: "preview", to: "production" }] },
  modules: [mobileApp({ mobileDistribution: easMobileDistribution() })],
});
```

## 📋 Unit file keys

In the app's `shiplane.unit.yml`, next to `module: mobile-app`.

| Key           | Default            | Means                                                        |
| ------------- | ------------------ | ------------------------------------------------------------ |
| `update`      | required           | The package script that publishes an update, per environment |
| `versionFile` | `app-version.json` | Each environment's binary version                            |

Source: `EasOptions` in `src/eas-mobile-distribution.adapter.ts`.

## 🧪 Example

From [`examples/apps/mobile/shiplane.unit.yml`](./examples/apps/mobile/shiplane.unit.yml):

```yaml
module: mobile-app
update:
  preview: eas:update:preview
  production: eas:update:production
```

`pnpm shiplane ship --dry-run` in that repository prints both ways a ship to preview could go:

```text
  Plan  ·  preview  · nothing runs
  Order  1 mobile · Latest

  mobile@1.0.0 → EAS preview, iOS and Android  (not tagged yet: release first)
    this machine
      EXPO_ATLAS=false APP_VARIANT=preview pnpm exec eas build --profile preview --platform all --auto-submit --no-wait
    GitHub Actions
      gh workflow run ship.yml --ref mobile@1.0.0 -f units=mobile -f destination=eas/preview
    this machine
      APP_VARIANT=preview pnpm run eas:update:preview
    GitHub Actions
      gh workflow run ship.yml --ref mobile@1.0.0 -f units=mobile -f destination=eas/preview
```

At release time EAS decides: **a build when the fingerprint moved, an update when it did not.**
Either ships from this machine or through the ship workflow: the first environment from its tag, the
next ones from the default branch, where promotion moved their version.

- Builds return at once (`--no-wait`).
- An update script with `--rollout-percentage` starts a staged rollout that `shiplane promote`
  widens.
- Off a terminal, such as on a runner, `eas update` needs a message: shiplane passes the tag
  (`pnpm run eas:update:preview --message mobile@1.0.0`) unless the script already has `--message`,
  `-m` or `--auto`.

### On a release path

With `releasePath: ["preview", "production"]`, a step before users ships a test version, such as
`mobile@3.1.0-preview.0`. Stores refuse that suffix, so **the app itself says `3.1.0`**.

|                   | What happens                                                                       |
| ----------------- | ---------------------------------------------------------------------------------- |
| Build or update   | An update when the last builds of the step can run this code, else a build         |
| `versionFile`     | Written for the build only, then put back. The release PR moves it for users       |
| A running build   | Its record stays in progress. The next run asks EAS, and never starts a second one |
| A failed platform | The next run builds or submits only what is missing                                |
| `shiplane try`    | An update on an EAS branch named after yours, left out when native code changed    |

- Keep `cli.requireCommit` off in `eas.json`: EAS refuses a version nobody committed when it is on.
- Two test builds of one release both say `3.1.0`. Testers need the newest one before its updates.
- To widen a rollout to more users, run `pnpm shiplane ship mobile --channel eas/production`.

`setup` offers this adapter for a folder with an `eas.json`.

A preview build that failed after main moved on is offered again as released: each platform builds
or submits only what EAS shows missing, from the tag's commit
([Retry a failed release](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-release.md#a-mobile-build-failed-and-main-moved-on)).

## 🔑 Tools and sign-ins

| Tool  | Checked with                       | Fixed with                        | In CI        |
| ----- | ---------------------------------- | --------------------------------- | ------------ |
| `eas` | `pnpm exec eas whoami`, in the app | `pnpm exec eas login`, in the app | `EXPO_TOKEN` |

Source: `requirements` in `src/eas-mobile-distribution.adapter.ts`. `pnpm shiplane doctor` runs each
check and offers the fix.

## 📚 Documentation

| If you want to…                                    | Read                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| write or understand a plugin                       | 🔌 [Plugins](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/plugins.md)             |
| learn the release tool this plugin fills a port of | 🚢 [shiplane](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md)         |
| get a specific task done                           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to.md)        |
| look up a command, field or rule                   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/reference.md)         |
| see what changed in each release                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane-eas/CHANGELOG.md) |
