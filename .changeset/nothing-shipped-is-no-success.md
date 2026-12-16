---
"shiplane": patch
---

A run that shipped nothing no longer looks like a success. shiplane now exits 1 when the way you
forced with `--via` cannot ship a unit, after the others shipped, and no longer names the next step.
`shiplane ship` exits 1 too without a terminal and without `--yes`.
