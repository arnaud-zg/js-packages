[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · **💡
Explanation**

# 💡 Explanation: `expo-native-guard`

## Why the loaders are functions, not static imports

Bundlers, Metro included, evaluate top-level static imports eagerly. They do so whatever branch of
code runs. A native-only module doesn't resolve inside Expo Go. A static
`import { CameraView } from "./CameraView"` would throw before `isRunningInExpoGo()` is ever
checked. That crash is what `expo-native-guard` exists to prevent. An `import()` or `require()` call
inside a function body only resolves its module once that branch runs.

## Why `import()` loaders

`import("./CameraView")` is typed from the module, with the path written once. The factory picks the
export named like the component from each module. Callers get the native props. A fallback that does
not take them is a type error while you still work in Expo Go:

```text
Types of property 'CameraView' are incompatible.
```

`import()` is async, so the component renders nothing until its module is loaded: about one frame in
a store build. The module loads once, when the component is created, and only on its branch. If the
native module fails to load, the Expo Go fallback shows with its badge instead of a crash.

## When to use `require()` loaders

Use `import()` loaders first. Use `require()` loaders only when the component must render on the
first frame. `require()` returns `any`. Cast each one to its module: the cast keeps the check and
satisfies type-aware lint (`no-unsafe-return`):

```tsx
native: () => (require("./CameraView") as typeof import("./CameraView")).CameraView,
```

Without the cast, nothing compares the two components.

## Why the Expo Go fallback gets a visible indicator, not just a passing test

A unit test that mocks `isRunningInExpoGo()` proves each branch's own logic in isolation. It doesn't
prove that what's currently on screen, in a real Expo Go session, still matches the native branch a
reviewer or QA pass exercised separately (or vice versa). `withExpoGoIndicator` is a runtime nudge
for exactly that gap: it only ever renders when the app is actually running in Expo Go, never in a
dev client or a production build. Seeing the badge is the signal "you're looking at the fallback
path: the native path is separate code and still needs its own pass before shipping." It doesn't
replace testing either path; both loaders still need their own coverage, same as any other branch.

## Why the implementation layer stays thin

Everything native-vs-Expo-Go specific belongs in the two loaders: the permission API shape, how a
photo gets captured, how a native module is resolved. Anything that doesn't depend on which
environment is running belongs outside `expo-native-guard`, in whatever shared logic both loaders
can call into. If a native and an Expo Go implementation of the same feature start looking like two
large, mostly-duplicated files, that's a sign shared logic hasn't been factored out of the caller
yet, not a sign this package needs new options.

## Why the indicator uses only `react-native`

`withExpoGoIndicator` wraps the fallback in an internal `ExpoGoIndicator` component (the frame and
the badge) styled with `StyleSheet.create` and nothing else: no UI or styling library beyond
`react-native`. Tests render real `react-native` primitives via `react-native-web` (dev-only, see
`vitest.config.ts`), not a hand-rolled stub, so its coverage exercises the same component tree shape
a consumer would actually get. The package is published standalone (`tsdown` to `dist/`) because the
problem it solves isn't specific to any one app or monorepo.
