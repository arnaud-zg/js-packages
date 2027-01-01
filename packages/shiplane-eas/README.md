# 🔌 @shiplane/eas

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/shiplane/README.md"><code>shiplane</code></a></td><td><a href="https://www.npmjs.com/package/shiplane"><img src="https://img.shields.io/npm/v/shiplane.svg?label=npm" alt="shiplane npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=shiplane"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=downloads" alt="shiplane npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/shiplane.svg" alt="shiplane maturity"></a></td></tr>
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
  releasePath: ["preview", "production"],
  modules: [mobileApp({ mobileDistribution: easMobileDistribution() })],
});
```

## 📋 Unit file keys

In the app's `shiplane.unit.yml`, next to `module: mobile-app`.

| Key           | Default            | Means                                                                                                                                               |
| ------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `update`      | required           | The package script that publishes an update, per environment                                                                                        |
| `versionFile` | `app-version.json` | Each environment's binary version                                                                                                                   |
| `url`         | none               | Where to open it, such as its expo.dev, TestFlight or store page, per environment. Linked from the run page, the comments and the GitHub deployment |
| `rollout`     | see below          | What an update must show before it reaches more people                                                                                              |

### Widen a rollout by your own rules

Each step of `rollout` says how many people it reaches, and what the update must show first:

```yaml
rollout:
  - { to: 10, minHours: 6 }
  - { to: 50, minLaunches: 1000, maxCrashPercent: 0.5 }
  - { to: 100, minLaunches: 10000, maxCrashPercent: 0.1, minHours: 72 }
```

| Key               | Default  | Means                                                     |
| ----------------- | -------- | --------------------------------------------------------- |
| `to`              | required | The share of people it reaches; the last step is `100`    |
| `minLaunches`     | `1`      | Launches EAS counted, over its last 7 days                |
| `maxCrashPercent` | `0`      | The share of launches that may crash; `0` allows no crash |
| `minHours`        | `24`     | Hours since the update went out                           |

A step earned is suggested. One not earned suggests staying, and says what is missing. A person
always picks. Without `rollout`, the steps are 10, 25, 50 and 100%, with the defaults above.

Source: `EasOptions` in `src/eas-mobile-distribution.adapter.ts`.

## 🧪 Example

From [`examples/apps/mobile/shiplane.unit.yml`](./examples/apps/mobile/shiplane.unit.yml):

```yaml
module: mobile-app
update:
  preview: eas:update:preview
  production: eas:update:production
```

`pnpm shiplane --dry-run` in that repository prints both ways a release to preview could go:

```text
  mobile@1.0.0 would ship to preview
  after its release PR merges

  Plan  ·  preview  · nothing runs
  Order  1 mobile · Latest

  mobile@1.0.0 → EAS preview, iOS and Android
    this machine
      EXPO_ATLAS=false APP_VARIANT=preview pnpm exec eas build --profile preview --platform all --auto-submit --no-wait
    GitHub Actions
      gh workflow run ship.yml --ref mobile@1.0.0 -f units=mobile -f destination=eas/preview
    this machine
      APP_VARIANT=preview pnpm run eas:update:preview
    GitHub Actions
      gh workflow run ship.yml --ref mobile@1.0.0 -f units=mobile -f destination=eas/preview
```

EAS decides at release time: **a build when the native code changed, an update when it did not.**

**Users get the version you tested**, even when `main` moved on: `pnpm shiplane promote` ships its
tag. Once `main` moved on, that ship goes through GitHub Actions, so it needs the
[ship workflow](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-ci.md).

An optional step ships a test version, such as `mobile@3.1.0-rc.0`. Stores refuse that suffix, so
**the app itself says `3.1.0`**.

|                   | What happens                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| Build or update   | An update when the last builds of the step can run this code, else a build                         |
| `versionFile`     | Written for the ship only, then put back. The release PR moves it for the first step               |
| A running build   | Its record stays in progress. The next run asks EAS, and never starts a second one                 |
| A failed platform | The next run builds or submits only what is missing                                                |
| A build you chose | Every step gets a build of that version, users included                                            |
| Going back        | An update with the older code. When users have a newer build with other native code, release a fix |
| `shiplane try`    | An update on an EAS branch named after yours, left out when native code changed                    |

- Builds return at once (`--no-wait`).
- An update script with `--rollout-percentage` starts with some of your users. To reach more of
  them, run `pnpm shiplane ship mobile --channel eas/production`:
  [your rules](#widen-a-rollout-by-your-own-rules) say when it is safe.
- Off a terminal, such as on a runner, `eas update` needs a message. Shiplane passes the tag
  (`--message mobile@3.1.0`), unless the script already has `--message`, `-m` or `--auto`.
- Keep `cli.requireCommit` off in `eas.json`: EAS refuses a version nobody committed when it is on.
- Two test builds of one release both say `3.1.0`. Testers need the newest one before its updates.

`setup` offers this adapter for a folder with an `eas.json`.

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
