---
"shiplane": patch
---

A release PR that can no longer merge once another release PR from the same run merged stops the run
with why (the PR that merged first, the files both changed) and a choice: merge main into it and
version it again (the default, a plain push), rebuild it from main with a confirmed force push where
the repository allows it, replace it, or leave it.
