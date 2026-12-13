[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · **📖 Reference** ·
[💡 Explanation](./explanation.md)

# 📖 Reference

## Exports

| Package             | Subpath | Resolves to     | Needs                                       |
| ------------------- | ------- | --------------- | ------------------------------------------- |
| `expo-native-guard` | `.`     | `dist/index.js` | `expo`, `react`, `react-native` (peer deps) |

`expo`, `react`, and `react-native` are peer dependencies of `expo-native-guard`, not bundled: a
consuming app always supplies its own, avoiding duplicate React instances. Ranges are floors, not
pins: `expo` requires `>=50.0.0`, the first SDK exporting `isRunningInExpoGo`; `react-native`
requires its paired minimum, `>=0.73.0`.

## API

### `createExpoGoAwareComponent`

```ts
// import() loaders: typed from the modules, `name` picks the export.
function createExpoGoAwareComponent<K extends string, N, E>(
  name: K,
  loaders: { native: () => Promise<N>; expoGo: () => Promise<E> },
): ComponentType<PropsOf<N[K]>>;

// require() loaders: the component renders on the first frame.
function createExpoGoAwareComponent<P extends object>(
  name: string,
  loaders: { native: () => ComponentType<P>; expoGo: () => ComponentType<P> },
): ComponentType<P>;
```

Picks between a native and an Expo Go component. The `expoGo` result is wrapped with
`withExpoGoIndicator(name)` automatically. Loaders are functions, never static imports, see
[Explanation § Static vs dynamic import](./explanation.md#static-vs-dynamic-import).

With `import()` loaders, `name` must be an export of both modules, and the fallback must take the
native props. The component renders once its module loads, loads it once, and shows the Expo Go
fallback if the native module fails to load. With `require()` loaders, cast each one to its module.
Which to pick: [Explanation § Choose a loader](./explanation.md#choose-a-loader).

## `loadExpoGoAwareModule`

```ts
function loadExpoGoAwareModule<T>(loaders: { native: () => T; expoGo: () => T }): T;
```

The lower-level primitive `createExpoGoAwareComponent` is built on: picks between two loaders for
any value, not just a component.

## `resolveUnlessExpoGo`

```ts
function resolveUnlessExpoGo<T>(resolve: () => T): T | null;
```

For a single native lookup (`requireNativeModule`/`requireNativeView`) rather than two full
implementations. Returns `null` in Expo Go instead of throwing. Equivalent to
`loadExpoGoAwareModule({ native: resolve, expoGo: () => null })`.

## `withExpoGoIndicator`

```ts
function withExpoGoIndicator<P extends object>(
  Component: ComponentType<P>,
  name: string,
): ComponentType<P>;
```

Wraps a component with a visible reminder that it's a stand-in: a dotted red border and a
`<name> · Expo Go` badge, built from plain `react-native` `View`/`Text`/`StyleSheet`, no other
dependency. `createExpoGoAwareComponent` applies this automatically; only needed directly when
composing `loadExpoGoAwareModule` by hand.

## Example

[`examples/camera/index.ts`](../../packages/expo-native-guard/examples/camera/index.ts) guards a
camera with `import()` loaders, beside its
[native module](../../packages/expo-native-guard/examples/camera/CameraView.tsx) and its
[Expo Go placeholder](../../packages/expo-native-guard/examples/camera/CameraView.expoGo.tsx).
`src/__tests__/examples.integration.test.tsx` renders it in a development build and in Expo Go.
