[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `vite-workspace-resolver`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · **💡
Explanation**

# 💡 Explanation

Your tests import a workspace package the way your app does, with no `resolve.alias` entry to keep
by hand for each package and subpath. One Vite plugin scans every workspace package once and
resolves its `exports` subpaths and its unexported `src/` files, the two cases Vite's test resolver
leaves out. The exports logic itself comes from `resolve.exports`, a small library that follows
Node's own rules, so this package owns only the scan and the wiring.

## Why Vite needs this plugin

Vite's test resolver won't follow a workspace package's `package.json` `exports` map for non-`.`
subpaths, and can't reach into a package's `src/` for files that aren't exported at all.
`workspaceExports` scans every workspace package once and resolves both cases directly, so no
consuming `vitest.config.ts` needs its own hand-rolled alias. Specifiers naming a package outside
the workspace return `null`, leaving them to Vite's default resolver.

The plugin's type declares only the fields it needs rather than importing Vite's `Plugin` type,
which would drag Vite's large, version-fragile type graph (its CSS and PostCSS types) into this
package's build.

## Design notes

- Exports-map resolution itself is delegated to
  [`resolve.exports`](https://github.com/lukeed/resolve.exports) — a tiny, spec-compliant
  implementation of the actual Node ESM resolution algorithm (conditional exports, wildcard
  subpaths). This package only owns the workspace scan and Vite plugin wiring, not exports-map
  parsing.
- Deep `src/` imports (`<pkg>/src/<rest>`) are a separate mechanism — for reaching a file that isn't
  declared in the package's `exports` map at all. Probes `.ts`/`.tsx` extensions, since Vite doesn't
  re-probe a `resolveId` return value.
- Ships as a built package (`tsdown` → `dist/`), not raw source — a package consumed inside a
  `vitest.config.ts` file needs plain JS. Node's synchronous config-loading path only transpiles the
  config file itself, not files reached transitively through an `import`.
