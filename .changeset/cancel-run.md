---
"shiplane": minor
"@shiplane/github": minor
---

While following CI runs, c cancels the picked run once the person says so: where users are, by
typing the environment's name. A cancelled run fails the ship. CI pipeline adapters may implement
`cancelRun(run)`, and a run's state may read `cancelled`; `@shiplane/github` cancels with
`gh run cancel`.
