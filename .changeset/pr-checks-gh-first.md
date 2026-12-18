---
"maturity-score": patch
"@maturity-score/github": patch
---

`maturity-score pr` checks `gh auth status` before the round plays: with `gh` missing or signed out,
it stops at once and says how to fix it, instead of after the round and its push. A `PullRequests`
adapter may add `ready()` for such a check.
