# 📦 expo-pnpm-catalog

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22.12.0-339933?logo=node.js&logoColor=white" alt="Node >=22.12.0">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/expo-pnpm-catalog/README.md"><code>expo-pnpm-catalog</code></a></td><td><a href="https://www.npmjs.com/package/expo-pnpm-catalog"><img src="https://img.shields.io/npm/v/expo-pnpm-catalog.svg?label=npm" alt="expo-pnpm-catalog npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=expo-pnpm-catalog"><img src="https://img.shields.io/npm/dm/expo-pnpm-catalog.svg?label=downloads" alt="expo-pnpm-catalog npm downloads"></a></td><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/expo-pnpm-catalog.svg" alt="expo-pnpm-catalog maturity"></a></td></tr>
</table>

</div>

**Run `expo-doctor` and `expo install --fix` in a pnpm workspace that uses
[catalogs](https://pnpm.io/catalogs): the `catalog:` versions are resolved first, and your
`package.json` is restored after.** Expo's tools expect concrete version strings and can't read
`catalog:` references, so `expo-pnpm-catalog` runs the real Expo tooling against the resolved
manifest.

```text
$ npx expo-pnpm-catalog check

  Expo catalog check — 26 packages
  17 from . · 9 additional from other workspace packages

  ✗ expo-doctor reported issues
  → Run expo-pnpm-catalog sync to fix version drift
```

## ⚡ Install

```bash
npm install --save-dev expo-pnpm-catalog
npx expo-pnpm-catalog check --app-dir apps/expo
```

## ⚙️ Usage

Run directly with `npx`, or add scripts to your workspace root `package.json`:

```json
{
  "scripts": {
    "catalog:check": "expo-pnpm-catalog check --app-dir apps/expo",
    "catalog:sync": "expo-pnpm-catalog sync --app-dir apps/expo"
  }
}
```

`check` resolves every `catalog:*` reference, in the Expo app and in every other workspace package
that shares an Expo-managed dependency, runs `expo-doctor` against that resolved manifest, then
restores the original file regardless of outcome (including on `Ctrl-C`).

`health` says which of three states the app is in, and `--require` picks the one your pipeline
needs:

| State          | Means                                             | What to do                   |
| -------------- | ------------------------------------------------- | ---------------------------- |
| `all-green`    | `expo-doctor` passes                              | nothing                      |
| `out-of-sync`  | only versions differ from what the Expo SDK wants | `expo-pnpm-catalog sync`     |
| `needs-repair` | `expo-doctor` found more, which `sync` cannot fix | fix what `expo-doctor` lists |

`sync` runs `expo install --fix` against the resolved manifest, writes the versions the current Expo
SDK wants back into the matching `catalogs.*` section of `pnpm-workspace.yaml` (preserving comments
and formatting), and runs `pnpm install`. Packages listed under `expo.install.exclude` in the Expo
app's `package.json` are skipped.

## 📋 Options

```
Usage: expo-pnpm-catalog check [options]

Options:
  --dry-run         show resolved versions per package without running expo-doctor
  --app-dir <path>  path to the Expo app (defaults to the current working directory)
```

```
Usage: expo-pnpm-catalog health [options]

Options:
  --require <state>  the least the app must reach to exit 0 (choices: "needs-repair", "out-of-sync",
                     "all-green", default: "all-green")
  --app-dir <path>   path to the Expo app (defaults to the current working directory)
```

```
Usage: expo-pnpm-catalog sync [options]

Options:
  --dry-run         show what would change without applying it
  -y, --yes         skip the confirmation prompt
  --app-dir <path>  path to the Expo app (defaults to the current working directory)
```

Source: `src/cli.ts`.

## 🧰 Programmatic use

```ts
import path from "path";
import { findWorkspaceRoot, runCheck, runSync } from "expo-pnpm-catalog";

const appDir = path.resolve("apps/expo");
const rootDir = findWorkspaceRoot(appDir);
const paths = {
  appDir,
  rootDir,
  workspaceYamlPath: path.join(rootDir, "pnpm-workspace.yaml"),
  packageJsonPath: path.join(appDir, "package.json"),
};

const passed = runCheck(paths, { dryRun: false });
await runSync(paths, { dryRun: false, yes: true });
```

## 🔑 Requirements

- A pnpm workspace (a `pnpm-workspace.yaml` somewhere above the Expo app)
- An Expo app whose `package.json` declares Expo-managed dependencies via `catalog:` references
  (e.g. `"expo-camera": "catalog:expo"`)

## 📚 Documentation

| If you want to…                  | Read                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch     | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-pnpm-catalog/tutorial.md)       |
| get a specific task done         | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-pnpm-catalog/how-to.md)    |
| look up a command, field or rule | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-pnpm-catalog/reference.md)     |
| understand why it works this way | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-pnpm-catalog/explanation.md) |
| see what changed in each release | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/expo-pnpm-catalog/CHANGELOG.md) |
