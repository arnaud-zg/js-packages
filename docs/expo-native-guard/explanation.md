[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `expo-native-guard`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · **💡
Explanation**

# 💡 Explanation

Your app keeps opening in Expo Go even when it uses a library with its own native code, like a spare
tyre that gets you home instead of a breakdown. The idea is to load that library only when it is
needed, through a function, so Expo Go never runs the import that crashes it, and to show a badge so
the fallback is never mistaken for the real thing. The cost is a loader to choose: `require()` is
synchronous but untyped, `import()` is typed but asynchronous.

<p align="center">
  <img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/packages/expo-native-guard/assets/how-it-works-phone.png" width="400" alt="Will your screen crash Expo Go? Your screen uses a component that needs native code, CameraView. The guard, createExpoGoAwareComponent, checks where the app runs. In Expo Go, the expoGo loader shows the fallback, in a dotted red border with a 'CameraView · Expo Go' badge. In a dev build or the store app, the native loader shows the real component." />
</p>

## Static vs dynamic import

| Form                                                | The module runs               |
| --------------------------------------------------- | ----------------------------- |
| Static: `import { CameraView } from "./CameraView"` | At app start: crashes Expo Go |
| `() => require("./CameraView")`                     | When called. Sync, but `any`  |
| Dynamic: `() => import("./CameraView")`             | When called. Typed, but async |

So the loaders are always functions. Which one: [Choose a loader](#choose-a-loader).

## Why `import()` loaders

The factory picks the export named like the component from each module. Callers get the native
props. A fallback that does not take them is a type error while you still work in Expo Go:

```text
Types of property 'CameraView' are incompatible.
```

The module loads once, when the component is created, and only on its branch. If the native module
fails to load, the Expo Go fallback shows with its badge instead of a crash.

## Choose a loader

| You need                                                       | Use         | Why                                                    |
| -------------------------------------------------------------- | ----------- | ------------------------------------------------------ |
| Most components                                                | `import()`  | Typed from the module, no cast, safe if the load fails |
| The component on the first frame (inline text, no layout jump) | `require()` | `import()` renders nothing for about one frame         |
| Tests that render it with `getBy...`, no `await`               | `require()` | `import()` needs `await findBy...`                     |
| Code written for 0.1                                           | `require()` | It keeps working, no change needed                     |

`require()` returns `any`, so cast each loader to its module. Without the cast, nothing compares the
two components, and type-aware lint flags the loader. The cast form is in
[How-to § Render on the first frame](./how-to.md#render-on-the-first-frame-with-require-loaders).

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
