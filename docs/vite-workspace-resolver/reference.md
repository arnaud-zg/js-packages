[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `vite-workspace-resolver`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · **📖 Reference** ·
[💡 Explanation](./explanation.md)

# 📖 Reference

## Exports

| Package                   | Subpath | Resolves to     | Needs                                     |
| ------------------------- | ------- | --------------- | ----------------------------------------- |
| `vite-workspace-resolver` | `.`     | `dist/index.js` | nothing extra (bundles `resolve.exports`) |

## `workspaceExports(rootDir, options?)`

| Option   | Type       | Default        | Description                                                    |
| -------- | ---------- | -------------- | -------------------------------------------------------------- |
| `groups` | `string[]` | `["packages"]` | Directories under `rootDir` whose direct children are packages |

```ts
workspaceExports(root, { groups: ["packages", "tooling", "apps"] });
```

Every directory with a named `package.json` under one of the groups is a workspace package, whatever
its scope. Specifiers that don't name one (`react`, relative paths) return `null` and fall through
to Vite's default resolver.

A `package.json` that is not valid JSON makes `workspaceExports` throw
`Malformed package.json at <path>`, naming the file; the parse error is kept as its `cause`.

## Example

[`examples/workspace/apps/web/vitest.config.ts`](../../packages/vite-workspace-resolver/examples/workspace/apps/web/vitest.config.ts)
adds the plugin to an app of a workspace with `packages/`, `tooling/` and `apps/` groups.
`src/__tests__/examples.integration.test.ts` resolves an `exports` subpath, a deep `src/` file and a
`tooling/` package through it.
