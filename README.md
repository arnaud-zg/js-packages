# 📦 packages

<p align="center">
  <img src="assets/icon.png" width="128" height="128" alt="arnaud-zg packages logo" />
</p>

<div align="center">
  <b>Small, focused, well-tested npm packages for TypeScript projects: Expo and React Native apps, Vite and Vitest monorepos, and AI coding agents.</b>
  <br/>
  Each one is standalone: install only what you need, nothing else comes along.
</div>

---

<div align="center">

<!-- Badges -->

<a href="https://opensource.org/licenses/MIT" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
<a href="https://pnpm.io/" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/Powered%20by-pnpm%20workspaces-F69220?logo=pnpm&logoColor=white" alt="Powered by pnpm workspaces"></a>
<a href="https://www.typescriptlang.org/" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript"></a>
<a href="https://nodejs.org/api/esm.html" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/ESM-ready-F7DF1E?logo=javascript&logoColor=black" alt="ESM Ready"></a>
<a href="https://nodejs.org" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22"></a>
<br/>
<a href="https://www.npmjs.com/package/expo-pnpm-catalog" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/v/expo-pnpm-catalog.svg?label=expo-pnpm-catalog" alt="expo-pnpm-catalog npm version"></a>
<a href="https://www.npmjs.com/package/expo-native-guard" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/v/expo-native-guard.svg?label=expo-native-guard" alt="expo-native-guard npm version"></a>
<a href="https://www.npmjs.com/package/vite-workspace-resolver" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/v/vite-workspace-resolver.svg?label=vite-workspace-resolver" alt="vite-workspace-resolver npm version"></a>
<a href="https://www.npmjs.com/package/agent-context-budget" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/v/agent-context-budget.svg?label=agent-context-budget" alt="agent-context-budget npm version"></a>
<a href="https://www.npmjs.com/package/shiplane" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/v/shiplane.svg?label=shiplane" alt="shiplane npm version"></a>
<br/>
<a href="https://npm-stat.com/charts.html?package=expo-pnpm-catalog" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/dm/expo-pnpm-catalog.svg?label=expo-pnpm-catalog" alt="expo-pnpm-catalog npm downloads"></a>
<a href="https://npm-stat.com/charts.html?package=expo-native-guard" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/dm/expo-native-guard.svg?label=expo-native-guard" alt="expo-native-guard npm downloads"></a>
<a href="https://npm-stat.com/charts.html?package=vite-workspace-resolver" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/dm/vite-workspace-resolver.svg?label=vite-workspace-resolver" alt="vite-workspace-resolver npm downloads"></a>
<a href="https://npm-stat.com/charts.html?package=agent-context-budget" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/dm/agent-context-budget.svg?label=agent-context-budget" alt="agent-context-budget npm downloads"></a>
<a href="https://npm-stat.com/charts.html?package=shiplane" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/npm/dm/shiplane.svg?label=shiplane" alt="shiplane npm downloads"></a>

</div>

---

## 👋 What is this?

This repository is an incubator: a place to experiment with small libraries and publish them to npm.
Each package solves one specific problem, ships its own README, and is versioned and released
independently. They share a single toolchain (TypeScript, ESLint, Prettier, Vitest, Changesets) so
every package gets the same quality bar.

```mermaid
flowchart LR
  A[Experiment] --> B[Publish to npm] --> C[Grow with real users] --> D[Stable: 1.0.0] --> E[Mature: its own repo]
```

Once a package is stable (`1.0.0`) and has outgrown this repo, it moves to a dedicated one:
`js-packages` has served its purpose. See the
[package lifecycle](./docs/contributing/reference.md#package-lifecycle).

## 📦 Packages

| Package                                                                   | What it does                                                                                                                       | Install                                          |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [`expo-native-guard`](./packages/expo-native-guard/README.md)             | Load native-only modules (Nitro, TurboModules, custom Expo modules) without crashing in **Expo Go**, with a visible fallback badge | `npm install expo-native-guard`                  |
| [`expo-pnpm-catalog`](./packages/expo-pnpm-catalog/README.md)             | Check and sync **Expo SDK** versions in **pnpm catalogs**, like `expo-doctor` and `expo install --fix` for a whole workspace       | `npm install --save-dev expo-pnpm-catalog`       |
| [`vite-workspace-resolver`](./packages/vite-workspace-resolver/README.md) | Resolve workspace packages' **exports-map subpaths** and deep `src/` imports in **Vite/Vitest**, without per-package aliases       | `npm install --save-dev vite-workspace-resolver` |
| [`agent-context-budget`](./packages/agent-context-budget/README.md)       | Score **CLAUDE.md**, **AGENTS.md** and the docs they reference against **token budgets**, and show which sections to cut           | `npm install --save-dev agent-context-budget`    |
| [`shiplane`](./packages/shiplane/README.md)                               | Detect what changed, **version** it and **deploy** each app through plugins; `npx shiplane setup` sets it up in one command        | `npm install --save-dev shiplane`                |

More packages will land here over time. ⭐ Star or watch the repo to hear about them.

### 🤔 Which one do I need?

- **"My app crashes in Expo Go because a library needs native code."** →
  [`expo-native-guard`](./packages/expo-native-guard/README.md)
- **"`expo-doctor` can't read my `catalog:` versions in a pnpm monorepo."** →
  [`expo-pnpm-catalog`](./packages/expo-pnpm-catalog/README.md)
- **"Vitest can't resolve `@my/pkg/subpath` from another workspace package."** →
  [`vite-workspace-resolver`](./packages/vite-workspace-resolver/README.md)
- **"My CLAUDE.md keeps growing and every agent session pays for it."** →
  [`agent-context-budget`](./packages/agent-context-budget/README.md)
- **"Releasing several apps from one repo is a pile of scripts."** →
  [`shiplane`](./packages/shiplane/README.md)

## 📚 Documentation

Start at the **[documentation index](./docs/README.md)**: one folder per package, each with the same
four pages.

- 🚀 **Tutorial**: install and wire it up, step by step.
- 🛠️ **How-to**: short recipes for one task.
- 📖 **Reference**: every export, flag and option.
- 💡 **Explanation**: why it works the way it does.

## ❓ FAQ

**Does installing one package pull in the others?** No. Packages have no shared runtime and no
dependencies on each other.

**Are they production ready?** Every package is written in TypeScript, fully typed, tested with
Vitest, and released with semantic versioning and a changelog. Below `1.0.0`, a minor version may
break: pin it and read the changelog. See
[Versioning policy](./docs/contributing/explanation.md#versioning-policy).

**What happens when a package moves out?** It gets its own repo and keeps its npm name, so your
install does not change. Its README here will link to the new home.

**Found a bug or have an idea?** [Open an issue](https://github.com/arnaud-zg/packages/issues).
Feedback is very welcome.

## 🤝 Contributing

Issues and pull requests are welcome: [CONTRIBUTING.md](./CONTRIBUTING.md) walks through your first
pull request.

Each package is released independently with [Changesets](https://github.com/changesets/changesets);
see [How-to § Release a new version](./docs/contributing/how-to.md#release-a-new-version).

## 📄 License

[MIT](./LICENSE) © Arnaud Zheng
