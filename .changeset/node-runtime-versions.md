---
"shiplane": minor
---

When the Node.js on PATH is not one the builds ask for, a release builds with the newest installed
version that is, from where nvm, fnm, volta, mise, asdf or n keep theirs, and says which. The new
`runtime` key picks the one runtime the builds run on:
`nodeRuntime({ versions: ["~/tools/node/*"] })` looks in your own folders first,
`nodeRuntime({ versions: false })` never switches.
