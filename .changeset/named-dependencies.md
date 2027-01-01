---
"shiplane": patch
---

**Naming a unit without what it depends on now stops, and says what to add.** It covers
`shiplane promote cli` and the `units` of a GitHub Actions run, when the dependency is not released
yet. Before, `cli` shipped alone, and could not be installed.
