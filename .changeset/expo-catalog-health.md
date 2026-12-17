---
"expo-pnpm-catalog": minor
---

`expo-pnpm-catalog health` says whether an Expo app is all green, out of sync (`sync` fixes it) or
needs repair. `--require` picks the state a pipeline needs, so a version drift can pass while a
broken app still fails. `check` is unchanged.
