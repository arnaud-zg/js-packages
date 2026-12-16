---
"shiplane": minor
---

`shiplane` and `shiplane promote` ask where for each thing you picked, so one run can send a unit to
a test step and another to your users. Units that always release together are asked once and go
together. Everything is asked before anything ships, test steps ship first, and your users last.
When a release to your users would take along a unit you sent to another step, it stops and says so.
