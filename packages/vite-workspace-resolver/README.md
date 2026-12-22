# 🧭 vite-workspace-resolver

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/vite-workspace-resolver/README.md"><code>vite-workspace-resolver</code></a></td><td><a href="https://www.npmjs.com/package/vite-workspace-resolver"><img src="https://img.shields.io/npm/v/vite-workspace-resolver.svg?label=npm" alt="vite-workspace-resolver npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=vite-workspace-resolver"><img src="https://img.shields.io/npm/dm/vite-workspace-resolver.svg?label=downloads" alt="vite-workspace-resolver npm downloads"></a></td><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/vite-workspace-resolver.svg" alt="vite-workspace-resolver maturity"></a></td></tr>
</table>

</div>

**Import any file of a workspace package in your Vite tests without one `resolve.alias` per subpath:
one plugin follows every package's `exports` map and its `src/`.**

Vite's test resolver won't follow a workspace package's `exports` map for non-`"."` subpaths, and
can't reach into a package's `src/` for files that aren't exported at all.
`workspaceExports(rootDir)` scans every workspace package once and resolves both cases as a Vite
plugin, so you stop hand-rolling `resolve.alias` entries per package and subpath.

```mermaid
flowchart LR
    IMPORT["import '@acme/ui/button'"] --> PLUGIN["workspaceExports(rootDir)"]
    PLUGIN -->|"workspace package"| FILE["File from its exports map or src/"]
    PLUGIN -->|"anything else"| VITE["Vite's default resolver"]
```

## ⚡ Install

```sh
npm install --save-dev vite-workspace-resolver
```

```ts
import path from "node:path";
import { workspaceExports } from "vite-workspace-resolver";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [workspaceExports(path.resolve(__dirname, "../.."))],
});
```

## 🩹 Fixes these errors

```text
Failed to resolve import "@acme/ui/button" from "src/app.test.ts". Does the file exist?
```

```text
Missing "./button" specifier in "@acme/ui" package
```

## ⚙️ Usage

From a test, any of these resolve to the right file in the workspace:

```ts
import { core } from "@acme/sse/core"; // exports["./core"]
import { config } from "@acme/theme/src/config"; // deep src/ import, probes .ts/.tsx
import { tokens } from "@acme/tokens"; // exports["."]
```

Every directory with a named `package.json` under one of the groups is a workspace package, whatever
its scope. Specifiers that don't name one (`react`, relative paths) return `null` and fall through
to Vite's default resolver.

## 📋 Options

`workspaceExports(rootDir, options?)`:

| Option   | Type       | Default        | Description                                                    |
| -------- | ---------- | -------------- | -------------------------------------------------------------- |
| `groups` | `string[]` | `["packages"]` | Directories under `rootDir` whose direct children are packages |

```ts
workspaceExports(root, { groups: ["packages", "tooling", "apps"] });
```

Source: `src/workspaceExports.ts`.

## 📚 Documentation

| If you want to…                  | Read                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch     | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/vite-workspace-resolver/tutorial.md)       |
| get a specific task done         | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/vite-workspace-resolver/how-to.md)    |
| look up a command, field or rule | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/vite-workspace-resolver/reference.md)     |
| understand why it works this way | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/vite-workspace-resolver/explanation.md) |
| see what changed in each release | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/vite-workspace-resolver/CHANGELOG.md) |
