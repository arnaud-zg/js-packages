---
"shiplane": minor
---

A feature can check its options once the config loads: `check({ environments })` receives the
environments `deployApps` names and returns why its options do not fit, or `null`. A misspelled
environment then stops every command with the feature's own sentence, before anything ships.
