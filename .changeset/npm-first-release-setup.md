---
"shiplane": minor
"@shiplane/npm": minor
---

A first npm release on GitHub Actions no longer fails the run. Shiplane asks npm before anything is
written. A package npm does not trust yet waits for a later run, with every package that needs it,
and the rest ships. The run prints one command to ship it from your machine, which also makes npm
trust the ship workflow for it.
