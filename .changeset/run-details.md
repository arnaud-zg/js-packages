---
"shiplane": minor
"@shiplane/github": minor
---

While following CI runs, ↑ and ↓ pick a run, d shows its jobs and steps under it, and o opens its
page. A run that fails shows the last 20 lines of its failed step's log, unasked. CI pipeline
adapters may implement `failedLog(run)` and `openRun(run)`; `@shiplane/github` reads them with
`gh run view --log-failed` and `--web`.
