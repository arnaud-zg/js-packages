---
"expo-native-guard": minor
---

`createExpoGoAwareComponent` takes `import()` loaders:
`createExpoGoAwareComponent("CameraView", { native: () => import("./CameraView"), expoGo: () => import("./CameraView.expoGo") })`.
Both components are typed from their modules, with no cast: callers get the native props, and a
fallback whose props drift is a type error while you still work in Expo Go. The module loads once,
only on its branch. If the native module fails to load, the Expo Go fallback shows with its badge
instead of a crash. `require()` loaders still work, for a component that must render on the first
frame.
