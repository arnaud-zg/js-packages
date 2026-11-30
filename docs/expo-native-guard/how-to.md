[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides: `expo-native-guard`

## Fix a native module error in Expo Go

A library with its own native code crashes Expo Go as soon as it is imported: see
[Fix native module errors in Expo Go](./how-to-fix-native-module-errors.md).

## Guard a native-only component

Give `createExpoGoAwareComponent` the export name plus one `import()` loader per implementation.
Loaders are functions, never static imports, see
[Explanation § Why the loaders are functions](./explanation.md#why-the-loaders-are-functions-not-static-imports):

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

`import()` loaders are the default. The component renders nothing until its module loads, about one
frame. When that frame matters, use `require()` loaders, each cast to its module so the props check
still holds:

```tsx
import { createExpoGoAwareComponent } from "expo-native-guard";

export const CameraView = createExpoGoAwareComponent("CameraView", {
  native: () => (require("./CameraView") as typeof import("./CameraView")).CameraView,
  expoGo: () => (require("./CameraView.expoGo") as typeof import("./CameraView.expoGo")).CameraView,
});
```

Without the cast, `require()` is `any` and nothing compares the two components, see
[Explanation § When to use `require()` loaders](./explanation.md#when-to-use-require-loaders).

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
