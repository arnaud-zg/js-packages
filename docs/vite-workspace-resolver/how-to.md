[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `vite-workspace-resolver`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

## Resolve packages outside `packages/`

List every directory whose direct children are workspace packages:

```ts
workspaceExports(root, { groups: ["packages", "tooling", "apps"] });
```

## Example

[`examples/workspace/apps/web/vitest.config.ts`](../../packages/vite-workspace-resolver/examples/workspace/apps/web/vitest.config.ts)
adds the plugin to an app of a workspace with `packages/`, `tooling/` and `apps/` groups.
`src/__tests__/examples.integration.test.ts` resolves an `exports` subpath, a deep `src/` file and a
`tooling/` package through it.
