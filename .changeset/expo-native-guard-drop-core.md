---
"expo-native-guard": minor
---

Removes the `expo-native-guard/core` subpath. It promised no React import, but it imports `expo`,
which loads `react-native` and React. Import `loadExpoGoAwareModule` and `resolveUnlessExpoGo` from
`expo-native-guard` instead.
