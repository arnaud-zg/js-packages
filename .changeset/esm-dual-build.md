---
"agent-context-budget": minor
"expo-pnpm-catalog": minor
---

Ships ES modules beside CommonJS: `import` loads `dist/index.mjs`, `require()` keeps loading
`dist/index.js`, and the CLI runs as ESM. `engines.node` now reads `>=22.12.0`, the version the
dependencies already required.
