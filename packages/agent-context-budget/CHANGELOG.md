# agent-context-budget

## 0.2.2

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)

## 0.2.1

### Fixes

- The README leads with one bold sentence: what you get, then what does it. (https://github.com/arnaud-zg/js-packages/pull/316)

- The README opens with the same badges and family table as every package, and ends with its documentation and changelog. (https://github.com/arnaud-zg/js-packages/pull/315)

## 0.2.0

### Features

- [`d0103f7`](https://github.com/arnaud-zg/js-packages/commit/d0103f79df0ed047e8abc8539a48b6e671c750ec) - Ships ES modules only. On Node `>=22.12.0`, now the minimum and the version the dependencies already
  required, `import` and `require()` both load `dist/index.js`. Tools that cannot `require()` an ES
  module, such as Jest without its ESM mode or TypeScript with `moduleResolution: "node"`, need
  `import` instead.

### Fixes

- The README centers its badges, now with the Node version, and the table of the family's packages, and drops the downloads chart: the table already shows the downloads. (https://github.com/arnaud-zg/js-packages/pull/280)

- The README links its docs the same way as every other package, with one table of the four pages, and reads more easily. (https://github.com/arnaud-zg/js-packages/pull/307)

- Links point at the renamed repository, `arnaud-zg/js-packages`: the npm homepage and issues, the README links and `shiplane setup`'s hint to share a plugin. (https://github.com/arnaud-zg/js-packages/pull/280)

- [`50b6b87`](https://github.com/arnaud-zg/js-packages/commit/50b6b876f03ac1f8cb6319c2be9025c734be33fd) - The published JavaScript is 32% to 52% smaller, minified, and still tree-shakes as before, with
  names and source maps kept.

- The README opens with its license, TypeScript and ESM badges, and lists the package with its family's packages: version and downloads. (https://github.com/arnaud-zg/js-packages/pull/276)

- [`72f5b8e`](https://github.com/arnaud-zg/js-packages/commit/72f5b8e2234f046041f39c48e12d184aa90f1d0b) - `repository` names the repository each package is published from, which npm provenance checks.

## 0.1.3

### Patch Changes

- [#61](https://github.com/arnaud-zg/packages/pull/61) [`0afa067`](https://github.com/arnaud-zg/packages/commit/0afa067ce4d46dad2c9abf6690119367c83f2374) - README: same layout as every package, links to each guide page

🙏 Thanks to [@arnaud-zg](https://github.com/arnaud-zg) for this release!

## 0.1.2

### Patch Changes

- [#59](https://github.com/arnaud-zg/packages/pull/59) [`956673f`](https://github.com/arnaud-zg/packages/commit/956673f131cda3b7e1b25fe01c0dfb9124657147) - Update runtime dependencies to their latest stable versions.

- [#58](https://github.com/arnaud-zg/packages/pull/58) [`2b11fcf`](https://github.com/arnaud-zg/packages/commit/2b11fcf651ff2f47946199c0db726fc6938f8110) - The README links each guide page directly (tutorial, how-to, reference, explanation, or the example
  config) instead of a folder listing.

- [#56](https://github.com/arnaud-zg/packages/pull/56) [`8517d57`](https://github.com/arnaud-zg/packages/commit/8517d57bf1ff7ed13561d9686529a4718cf581da) - Clearer npm description and keywords, so the package shows up in npm and web search.

🙏 Thanks to [@arnaud-zg](https://github.com/arnaud-zg) for this release!

## 0.1.1

### Patch Changes

- Version forced to 0.1.1 instead of 0.2.0: rename the config file

- [#48](https://github.com/arnaud-zg/packages/pull/48) [`d4ca535`](https://github.com/arnaud-zg/packages/commit/d4ca53507dc9382c2ad234c2f9e34d61ee7dfcb2) Thanks [@arnaud-zg](https://github.com/arnaud-zg)! - Rename the config file to `agent-context-budget.config.json`. `context-budget.config.json` is still
  read, with a deprecation warning, and will be removed in the next release. If both files exist, the
  new one wins and the old one is ignored.

## 0.1.0

### Minor Changes

- [#13](https://github.com/arnaud-zg/packages/pull/13) [`a28c535`](https://github.com/arnaud-zg/packages/commit/a28c5357faf353882935eaac62f52f3b6de367a4) Thanks [@arnaud-zg](https://github.com/arnaud-zg)! - First release: `context-budget check` scores CLAUDE.md, AGENTS.md and the docs they reference
  against token budgets, and shows which sections to cut.
