---
"shiplane": minor
---

A release whose Node.js on PATH misses an `engines.node` range now builds with an installed version
that fits (nvm, fnm, volta, mise, asdf or n), and says which. Node somewhere else:
`runtime: nodeRuntime({ versions: ["~/tools/node/*"] })`.
