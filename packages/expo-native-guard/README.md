# 🛡️ expo-native-guard

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/expo-native-guard/README.md"><code>expo-native-guard</code></a></td><td><a href="https://www.npmjs.com/package/expo-native-guard"><img src="https://img.shields.io/npm/v/expo-native-guard.svg?label=npm" alt="expo-native-guard npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=expo-native-guard"><img src="https://img.shields.io/npm/dm/expo-native-guard.svg?label=downloads" alt="expo-native-guard npm downloads"></a></td><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/expo-native-guard.svg" alt="expo-native-guard maturity"></a></td></tr>
</table>

</div>

**Open every screen in Expo Go without a crash: a component that needs its own native module shows a
fallback there, and the real thing in a dev build.**

Expo Go only bundles Expo's own native modules, so any package with its own native binding (Nitro
modules like `react-native-vision-camera`, TurboModules like `react-native-onesignal`, a custom Expo
module like `expo-mascot`) throws at import or resolution time. This package makes that a
controlled, visible fallback instead of a crash.

<p align="center">
  <img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/packages/expo-native-guard/assets/how-it-works-phone.png" width="400" alt="Will your screen crash Expo Go? Your screen uses a component that needs native code, CameraView. The guard, createExpoGoAwareComponent, checks where the app runs. In Expo Go, the expoGo loader shows the fallback, in a dotted red border with a 'CameraView · Expo Go' badge. In a dev build or the store app, the native loader shows the real component." />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/packages/expo-native-guard/assets/expo-go-fallback.png" width="300" alt="In Expo Go, a camera screen shows a 'Pick a photo instead' fallback inside a dotted red border with a 'CameraView · Expo Go' badge" />
</p>

In Expo Go, the camera screen shows its fallback with the badge. In a development build or the store
app, the real camera shows and the badge never appears.

## ⚡ Install

```bash
npm install expo-native-guard
```

```tsx
import { createExpoGoAwareComponent } from "expo-native-guard";

export const CameraView = createExpoGoAwareComponent("CameraView", {
  native: () => import("./CameraView"),
  expoGo: () => import("./CameraView.expoGo"),
});
```

Use `import()` loaders first:

- **Expo Go never loads the native module**, because both loaders are functions.
- **Both components are typed from their modules**, so a fallback whose props drift from the native
  ones is a type error.
- **The `expoGo` result is marked**: it is wrapped with `withExpoGoIndicator`, using the given name.

Need the component on the first frame, or synchronous tests? See
[choose a loader](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/explanation.md#choose-a-loader).

## 🩹 Fixes Expo Go crashes from native code

Any library with its own native code crashes Expo Go. The message depends on the library, for
example:

```text
Error: Cannot find native module 'MyNativeModule'
```

Step by step:
[Fix native module errors in Expo Go](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/how-to.md#fix-a-native-module-error-in-expo-go).

## ⚙️ Usage

`loadExpoGoAwareModule` is the lower-level primitive `createExpoGoAwareComponent` is built on. It
picks between two loaders for any value, not just a component:

```ts
export const CameraView = loadExpoGoAwareModule({
  native: () => require("./CameraView").CameraView,
  expoGo: () => require("./CameraView.expoGo").CameraView,
});
```

`resolveUnlessExpoGo` is for a single native lookup (`requireNativeModule`/`requireNativeView`)
rather than two full implementations. It returns `null` in Expo Go instead of throwing, so the
caller can fall back to a plain JS/RN implementation:

```ts
const NativeView = resolveUnlessExpoGo(() => requireNativeView<Props>("MyNativeView"));

export default function MyView(props: Props) {
  const View = NativeView ?? MyFallbackView;
  return <View {...props} />;
}
```

`withExpoGoIndicator` adds a dotted red border and a `<name> · Expo Go` badge to a fallback. Use it
directly only when composing `loadExpoGoAwareModule` by hand:

```tsx
expoGo: () => withExpoGoIndicator(require("./CameraView.expoGo").CameraView, "CameraView"),
```

## 📋 Exports

`createExpoGoAwareComponent`, `loadExpoGoAwareModule`, `resolveUnlessExpoGo` and
`withExpoGoIndicator`, all from `expo-native-guard`. `expo`, `react` and `react-native` are peer
dependencies: `expo >=50.0.0`, `react-native >=0.73.0`.

Source: `src/index.ts`.

## 📚 Documentation

| If you want to…                      | Read                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch         | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/tutorial.md)                                                    |
| get a specific task done             | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/how-to.md)                                                 |
| look up a command, field or rule     | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/reference.md)                                                  |
| understand why it works this way     | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/explanation.md)                                              |
| fix a native module error in Expo Go | 🩹 [Fix native module errors](https://github.com/arnaud-zg/js-packages/blob/main/docs/expo-native-guard/how-to.md#fix-a-native-module-error-in-expo-go) |
| see what changed in each release     | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/expo-native-guard/CHANGELOG.md)                                              |
