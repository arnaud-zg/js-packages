---
"@maturity-score/github": minor
---

`publicDependents` takes `excludedOwners` in place of `owners`: the whole list of owners whose repos
never count. The repository's owner is left out only when `excludedOwners` is not set.
