---
"shiplane": minor
"@shiplane/npm": minor
---

A first npm release on GitHub Actions no longer fails the run. Shiplane asks npm before anything is
written. A package npm does not trust yet is left for a later run, with the steps to publish it once
and trust the workflow. The rest ships. When a package that ships depends on it, nothing ships.
