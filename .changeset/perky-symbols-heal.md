---
"expo-pnpm-catalog": patch
---

A malformed `package.json` or `pnpm-workspace.yaml` stops with an error naming the file and field,
and `check` reports a failed write of the Expo app's `package.json` as that error.
