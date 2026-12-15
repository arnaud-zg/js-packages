---
"shiplane": minor
---

A feature can check its options once the config loads: `check({ environments })` receives the steps
of `releasePath` and returns why its options do not fit, or `null`. A misspelled step then stops
every command with the feature's own sentence, before anything ships.
