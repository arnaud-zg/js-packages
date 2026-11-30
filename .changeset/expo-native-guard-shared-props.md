---
"expo-native-guard": patch
---

The docs show one props type shared by the native component and its Expo Go fallback, passed to
`createExpoGoAwareComponent<Props>`. TypeScript then catches a fallback that drifts from the native
props while you still work in Expo Go. Type tests lock this in. No code change.
