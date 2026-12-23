# expo-pnpm-catalog

## 0.3.9

### Fixes

- Updated dependencies [[`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e)]:
  - maturity-score@0.8.0

## 0.3.8

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)
- Updated dependencies [[`93dd0c7`](https://github.com/arnaud-zg/js-packages/commit/93dd0c72aba08e4ddcaad0d7d89465024959a727)]:
  - maturity-score@0.7.2

## 0.3.7

### Fixes

- Installs can pick up patches of the dependencies, `zod` included, without waiting for a release here. (https://github.com/arnaud-zg/js-packages/pull/408)
- Updated dependencies [[`89380fc`](https://github.com/arnaud-zg/js-packages/commit/89380fcfe94751ac5dee9c17910aeb8b25918166)]:
  - maturity-score@0.7.1

## 0.3.6

### Fixes

- Updated dependencies [[`07e1887`](https://github.com/arnaud-zg/js-packages/commit/07e1887b29dd21a2f1fcc4f660269086121ab216), [`01bdd46`](https://github.com/arnaud-zg/js-packages/commit/01bdd46787efb9aa28c2bd8651c86c221dc1d98f)]:
  - maturity-score@0.7.0

## 0.3.5

### Fixes

- Updated dependencies []:
  - maturity-score@0.6.0

## 0.3.4

### Fixes

- Updated dependencies [[`c653c11`](https://github.com/arnaud-zg/js-packages/commit/c653c112f1391d2084aeaa321aebb083d1a2375b), [`870e07a`](https://github.com/arnaud-zg/js-packages/commit/870e07af4e9e809fe4f1d91aab2febd736b5448b), [`f358a84`](https://github.com/arnaud-zg/js-packages/commit/f358a84ea3017b43eb3ead06d19bd8baa037ce94)]:
  - maturity-score@0.5.0

## 0.3.3

### Fixes

- Updated dependencies [[`d2b2835`](https://github.com/arnaud-zg/js-packages/commit/d2b2835b41f5ae6516c5a6980280a2326bef1415), [`ee78e3c`](https://github.com/arnaud-zg/js-packages/commit/ee78e3c59fd9e1905f583ab269f22db058a40441)]:
  - maturity-score@0.4.0

## 0.3.2

### Fixes

- Updated dependencies [[`b14c50d`](https://github.com/arnaud-zg/js-packages/commit/b14c50d7b305a957bb352af1c4f32e120208679d)]:
  - maturity-score@0.3.2

## 0.3.1

### Fixes

- Updated dependencies [[`98f0fe9`](https://github.com/arnaud-zg/js-packages/commit/98f0fe9469c19b8b135d67ddae478ff80ff5e20e)]:
  - maturity-score@0.3.1

## 0.3.0

### Features

- `expo-pnpm-catalog health` says whether an Expo app is all green, out of sync (`sync` fixes it) or needs repair. `--require` picks the state a pipeline needs, so a version drift can pass while a broken app still fails. `check` is unchanged. (https://github.com/arnaud-zg/js-packages/pull/356)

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

- [`0c0b580`](https://github.com/arnaud-zg/js-packages/commit/0c0b580f4c8c3e75a2093702ccecc552ae21f41c) - A malformed `package.json` or `pnpm-workspace.yaml` stops with an error naming the file and field,
  and `check` reports a failed write of the Expo app's `package.json` as that error.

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

- Two independent tools for Expo monorepos on pnpm.
  
  - **expo-native-guard**: stop Expo Go crashes on native-only modules. Swap in a visible fallback
    instead, so the team stays unblocked in Expo Go without losing sight of what still needs a real
    native test pass.
  - **expo-pnpm-catalog**: run `expo-doctor` and `expo install --fix` correctly against pnpm catalog
    versions, and keep catalogs in sync with what Expo actually wants — no more version drift across
    the workspace.
