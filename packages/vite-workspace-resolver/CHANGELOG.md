# vite-workspace-resolver

## 0.1.5

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)

## 0.1.4

### Fixes

- The README leads with one bold sentence: what you get, then what does it. (https://github.com/arnaud-zg/js-packages/pull/316)

- The README opens with the same badges and family table as every package, and ends with its documentation and changelog. (https://github.com/arnaud-zg/js-packages/pull/315)

## 0.1.3

### Fixes

- The README centers its badges, now with the Node version, and the table of the family's packages, and drops the downloads chart: the table already shows the downloads. (https://github.com/arnaud-zg/js-packages/pull/280)

- The README links its docs the same way as every other package, with one table of the four pages, and reads more easily. (https://github.com/arnaud-zg/js-packages/pull/307)

- [`cb052b8`](https://github.com/arnaud-zg/js-packages/commit/cb052b8df9a235d1e48a57a85510d5262b206e0f) - A malformed `package.json` in the workspace fails naming that file, instead of a bare JSON syntax
  error.

- Links point at the renamed repository, `arnaud-zg/js-packages`: the npm homepage and issues, the README links and `shiplane setup`'s hint to share a plugin. (https://github.com/arnaud-zg/js-packages/pull/280)

- [`50b6b87`](https://github.com/arnaud-zg/js-packages/commit/50b6b876f03ac1f8cb6319c2be9025c734be33fd) - The published JavaScript is 32% to 52% smaller, minified, and still tree-shakes as before, with
  names and source maps kept.

- The README opens with its license, TypeScript and ESM badges, and lists the package with its family's packages: version and downloads. (https://github.com/arnaud-zg/js-packages/pull/276)

- [`72f5b8e`](https://github.com/arnaud-zg/js-packages/commit/72f5b8e2234f046041f39c48e12d184aa90f1d0b) - `repository` names the repository each package is published from, which npm provenance checks.

## 0.1.2

### Patch Changes

- [#61](https://github.com/arnaud-zg/packages/pull/61) [`0afa067`](https://github.com/arnaud-zg/packages/commit/0afa067ce4d46dad2c9abf6690119367c83f2374) - README: same layout as every package, links to each guide page

🙏 Thanks to [@arnaud-zg](https://github.com/arnaud-zg) for this release!

## 0.1.1

### Patch Changes

- [#58](https://github.com/arnaud-zg/packages/pull/58) [`2b11fcf`](https://github.com/arnaud-zg/packages/commit/2b11fcf651ff2f47946199c0db726fc6938f8110) - The README links each guide page directly (tutorial, how-to, reference, explanation, or the example
  config) instead of a folder listing.

- [#56](https://github.com/arnaud-zg/packages/pull/56) [`8517d57`](https://github.com/arnaud-zg/packages/commit/8517d57bf1ff7ed13561d9686529a4718cf581da) - Clearer npm description and keywords, so the package shows up in npm and web search.

🙏 Thanks to [@arnaud-zg](https://github.com/arnaud-zg) for this release!

## 0.1.0

### Minor Changes

- [#11](https://github.com/arnaud-zg/packages/pull/11) [`8f0ceda`](https://github.com/arnaud-zg/packages/commit/8f0ceda8fddba57af91969623ab022ad53956600) Thanks [@arnaud-zg](https://github.com/arnaud-zg)! - Add `vite-workspace-resolver`: a Vite plugin that resolves workspace packages' exports-map subpaths
  and deep `src/` imports in tests, without per-package `resolve.alias` entries.
