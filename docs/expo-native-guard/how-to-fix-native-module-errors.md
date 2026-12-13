[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) › **Native module errors** ·
[📖 Reference](./reference.md) · [💡 Explanation](./explanation.md)

# 🛠️ Fix native module errors in Expo Go

Expo Go only contains Expo's own native code. Any library that ships its own native code (a camera,
a payment SDK, a push service, your own Expo module) has nothing to load in Expo Go, so the app
crashes as soon as that library is imported. A development build or the store app has the native
code, and works.

## What the crash looks like

The message depends on the library, for example:

```text
Error: Cannot find native module '...'
```

Other libraries word it differently. Whatever the message, the cause and the fix are the same.

## Keep Expo Go running with a fallback

Install the package:

```sh
npm install expo-native-guard
```

Put the library behind one file, write what Expo Go shows instead, then import a guarded version
everywhere else. Both loaders are `import()` calls, so Expo Go never evaluates the library:

```tsx
// NativeThing.tsx: the only file that imports the native library
export { Thing } from "any-native-library";
```

```tsx
// NativeThing.expoGo.tsx: what Expo Go shows instead
import { Text } from "react-native";

export const Thing = () => <Text>Not available in Expo Go</Text>;
```

```tsx
// Thing.ts: import this one everywhere
import { createExpoGoAwareComponent } from "expo-native-guard";

export const Thing = createExpoGoAwareComponent("Thing", {
  native: () => import("./NativeThing"),
  expoGo: () => import("./NativeThing.expoGo"),
});
```

In Expo Go the fallback renders with a `Thing · Expo Go` badge, so a placeholder is never mistaken
for the real screen. Everywhere else the real component loads and no badge shows.

Need it on the first frame? See
[How-to § Render on the first frame](./how-to.md#render-on-the-first-frame-with-require-loaders).

A static `import` of the library anywhere else in the app still crashes Expo Go: keep every import
of it behind the guard.

## Guard a value that is not a component

For an SDK client or any other value, use `loadExpoGoAwareModule` with the same two loaders:

```ts
import { loadExpoGoAwareModule } from "expo-native-guard";

export const payments = loadExpoGoAwareModule({
  native: () => require("./NativePayments").payments,
  expoGo: () => require("./NativePayments.expoGo").payments,
});
```

See [Reference](./reference.md) for every export.

## Or test the real library

To run the native code itself, use a
[development build](https://docs.expo.dev/develop/development-builds/introduction/) instead of Expo
Go. The guarded code needs no change: outside Expo Go it loads the native implementation.

## Related

- [Explanation § Why `import()` loaders](./explanation.md#why-import-loaders)
- [Explanation § Static vs dynamic import](./explanation.md#static-vs-dynamic-import)

## Example

[`examples/camera/index.ts`](../../packages/expo-native-guard/examples/camera/index.ts) is the fix
for a camera module: Expo Go renders its
[placeholder](../../packages/expo-native-guard/examples/camera/CameraView.expoGo.tsx) instead of
crashing. `src/__tests__/examples.integration.test.tsx` renders both sides.
