---
"agent-context-budget": minor
"expo-pnpm-catalog": minor
---

Ships ES modules only. On Node `>=22.12.0`, now the minimum and the version the dependencies already
required, `import` and `require()` both load `dist/index.js`. Tools that cannot `require()` an ES
module, such as Jest without its ESM mode or TypeScript with `moduleResolution: "node"`, need
`import` instead.
