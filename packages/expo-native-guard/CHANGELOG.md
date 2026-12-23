# expo-native-guard

## 0.2.4

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)

## 0.2.3

### Fixes

- The README explains the guard in one picture, readable on a phone and on npm, instead of a chart npm shows as code. (https://github.com/arnaud-zg/js-packages/pull/349)

## 0.2.2

### Fixes

- The fix for a native module error in Expo Go is now the first task of the how-to guides, in place of its own page. (https://github.com/arnaud-zg/js-packages/pull/314)

- The README leads with one bold sentence: what you get, then what does it. (https://github.com/arnaud-zg/js-packages/pull/316)

## 0.2.1

### Fixes

- The README centers its badges, now with the Node version, and the table of the family's packages, and drops the downloads chart: the table already shows the downloads. (https://github.com/arnaud-zg/js-packages/pull/280)

- The README links its docs the same way as every other package, with one table of the four pages, and reads more easily. (https://github.com/arnaud-zg/js-packages/pull/307)

- Links point at the renamed repository, `arnaud-zg/js-packages`: the npm homepage and issues, the README links and `shiplane setup`'s hint to share a plugin. (https://github.com/arnaud-zg/js-packages/pull/280)

- The README opens with its license, TypeScript and ESM badges, and lists the package with its family's packages: version and downloads. (https://github.com/arnaud-zg/js-packages/pull/276)

## 0.2.0

### Minor Changes

* Removes the `expo-native-guard/core` subpath. It promised no React import, but it imports `expo`, which loads `react-native` and React. Import `loadExpoGoAwareModule` and `resolveUnlessExpoGo` from `expo-native-guard` instead. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/197

* `createExpoGoAwareComponent` takes `import()` loaders: `createExpoGoAwareComponent("CameraView", { native: () => import("./CameraView"), expoGo: () => import("./CameraView.expoGo") })`. Both components are typed from their modules, with no cast: callers get the native props, and a fallback whose props drift is a type error while you still work in Expo Go. The module loads once, only on its branch. If the native module fails to load, the Expo Go fallback shows with its badge instead of a crash. `require()` loaders still work, for a component that must render on the first frame. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/198

## 0.1.4

### Patch Changes

* The Expo Go fallback badge renders from its own internal component; what it shows is unchanged. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/72

* The npm page links to the current repository, says what the package does for your app, and links one step-by-step page for every native module error in Expo Go. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/193

* The published JavaScript is minified, 32% to 52% smaller, and still tree-shakes as before: a bundler importing one function keeps the same bytes. Functions and classes keep their names, and source maps map back to the source. agent-context-budget and expo-pnpm-catalog stay CommonJS, with the same exports and command. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/154

* `repository` names the repository the package is published from, which npm provenance checks. by @arnaud-zg in https://github.com/arnaud-zg/js-packages/pull/172

## 0.1.3

### Patch Changes

- [#61](https://github.com/arnaud-zg/packages/pull/61) [`0afa067`](https://github.com/arnaud-zg/packages/commit/0afa067ce4d46dad2c9abf6690119367c83f2374) - README: same layout as every package, links to each guide page

🙏 Thanks to [@arnaud-zg](https://github.com/arnaud-zg) for this release!

## 0.1.2

### Patch Changes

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
