---
"shiplane": minor
"@shiplane/github": minor
---

A ship follows the CI runs it started all at once, without asking: each is said as it ends, a failed
one with its page, and Enter stops following, printing `gh run watch <id>` for each run still going.
`watch: false` or `--no-watch` still never follows. CI pipeline adapters implement `runState(run)`
(going, succeeded or failed) in place of `watch(run)`.
