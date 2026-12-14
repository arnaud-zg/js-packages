[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Fix a native module error in Expo Go](#fix-a-native-module-error-in-expo-go)
- [Guard a native-only component](#guard-a-native-only-component)
- [Render on the first frame with `require()` loaders](#render-on-the-first-frame-with-require-loaders)
- [Guard a value that is not a component](#guard-a-value-that-is-not-a-component)
- [Guard a single native lookup instead of two full implementations](#guard-a-single-native-lookup-instead-of-two-full-implementations)
- [Test the real library instead](#test-the-real-library-instead)

## Fix a native module error in Expo Go

The app crashes in Expo Go as soon as a library with its own native code is imported. The message
depends on the library, for example:

```text
Error: Cannot find native module '...'
```

Whatever the message, the fix is the same. Why it happens:
[Explanation § Static vs dynamic import](./explanation.md#static-vs-dynamic-import).

1. Make one file the only one that imports the library:

   ```tsx
   // NativeThing.tsx
   export { Thing } from "any-native-library";
   ```

2. Write what Expo Go shows instead:

   ```tsx
   // NativeThing.expoGo.tsx
   import { Text } from "react-native";

   export const Thing = () => <Text>Not available in Expo Go</Text>;
   ```

3. Guard it, then import this file everywhere else:

   ```tsx
   // Thing.ts
   import { createExpoGoAwareComponent } from "expo-native-guard";

   export const Thing = createExpoGoAwareComponent("Thing", {
     native: () => import("./NativeThing"),
     expoGo: () => import("./NativeThing.expoGo"),
   });
   ```

4. Remove every other static `import` of the library: one left anywhere still crashes Expo Go.

In Expo Go the fallback renders with a `Thing · Expo Go` badge; everywhere else the real component
loads.

## Guard a native-only component

Give `createExpoGoAwareComponent` the export name plus one `import()` loader per implementation.
Loaders are functions, never static imports, see
[Explanation § Static vs dynamic import](./explanation.md#static-vs-dynamic-import):

```tsx
import { createExpoGoAwareComponent } from "expo-native-guard";

export const CameraView = createExpoGoAwareComponent("CameraView", {
  native: () => import("./CameraView"),
  expoGo: () => import("./CameraView.expoGo"),
});
```

A fallback whose props drift from the native ones is a type error, see
[Explanation § Why `import()` loaders](./explanation.md#why-import-loaders). The `expoGo` result is
wrapped with `withExpoGoIndicator` automatically, see
[Reference § `withExpoGoIndicator`](./reference.md#withexpogoindicator) for what that renders.

## Render on the first frame with `require()` loaders

When the component must render on the first frame, use `require()` loaders, each cast to its module.
When to pick which: [Explanation § Choose a loader](./explanation.md#choose-a-loader).

```tsx
import { createExpoGoAwareComponent } from "expo-native-guard";

export const CameraView = createExpoGoAwareComponent("CameraView", {
  native: () => (require("./CameraView") as typeof import("./CameraView")).CameraView,
  expoGo: () => (require("./CameraView.expoGo") as typeof import("./CameraView.expoGo")).CameraView,
});
```

## Guard a value that is not a component

For an SDK client or any other value, give `loadExpoGoAwareModule` the same two loaders:

```ts
import { loadExpoGoAwareModule } from "expo-native-guard";

export const payments = loadExpoGoAwareModule({
  native: () => require("./NativePayments").payments,
  expoGo: () => require("./NativePayments.expoGo").payments,
});
```

See [Reference § `loadExpoGoAwareModule`](./reference.md#loadexpogoawaremodule).

## Guard a single native lookup instead of two full implementations

For a single `requireNativeModule`/`requireNativeView` call rather than a native/Expo Go pair, use
`resolveUnlessExpoGo`. It returns `null` in Expo Go instead of throwing, so the caller falls back to
a plain JS/RN implementation:

```ts
import { resolveUnlessExpoGo } from "expo-native-guard";

const NativeView = resolveUnlessExpoGo(() => requireNativeView<Props>("MyNativeView"));

export default function MyView(props: Props) {
  const View = NativeView ?? MyFallbackView;
  return <View {...props} />;
}
```

## Test the real library instead

To run the native code itself, use a
[development build](https://docs.expo.dev/develop/development-builds/introduction/) instead of Expo
Go. Guarded code needs no change: outside Expo Go it loads the native implementation.

## Example

[`examples/camera/index.ts`](../../packages/expo-native-guard/examples/camera/index.ts) guards a
camera with `import()` loaders, beside its
[native module](../../packages/expo-native-guard/examples/camera/CameraView.tsx) and its
[Expo Go placeholder](../../packages/expo-native-guard/examples/camera/CameraView.expoGo.tsx).
`src/__tests__/examples.integration.test.tsx` renders it in a development build and in Expo Go.
