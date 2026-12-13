[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Fix a native module error in Expo Go](#fix-a-native-module-error-in-expo-go)
- [Guard a native-only component](#guard-a-native-only-component)
- [Render on the first frame with `require()` loaders](#render-on-the-first-frame-with-require-loaders)
- [Guard a single native lookup instead of two full implementations](#guard-a-single-native-lookup-instead-of-two-full-implementations)

## Fix a native module error in Expo Go

A library with its own native code crashes Expo Go as soon as it is imported: see
[Fix native module errors in Expo Go](./how-to-fix-native-module-errors.md).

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

## Example

[`examples/camera/index.ts`](../../packages/expo-native-guard/examples/camera/index.ts) guards a
camera with `import()` loaders, beside its
[native module](../../packages/expo-native-guard/examples/camera/CameraView.tsx) and its
[Expo Go placeholder](../../packages/expo-native-guard/examples/camera/CameraView.expoGo.tsx).
`src/__tests__/examples.integration.test.tsx` renders it in a development build and in Expo Go.
