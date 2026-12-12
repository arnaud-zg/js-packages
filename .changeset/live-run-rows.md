---
"shiplane": minor
"@shiplane/github": minor
---

Following the runs a ship started shows a row per run from the moment it is dispatched: its tags as
a link to the run, the steps it ended of all, the step going now and its time. Each run is said with
its time and page as it ends; q, Enter or Ctrl-C leave the runs going and print each one's page. CI
pipeline adapters implement `runDetail(run)`, its state with its jobs and their steps, in place of
`runState(run)`.
