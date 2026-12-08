---
"shiplane": minor
"@shiplane/github": patch
---

Each platform ships in its own GitHub environment, `<provider>/<environment>` such as
`fly/production`: a ship through CI dispatches one run per platform, so each keeps its own secrets
and branch rules, and the deploy record carries the same name. The `ship.yml` setup writes offers
those names; `shiplane doctor` offers to update one written before. `doctor --ci` in a platform's
environment checks only that platform's units and secrets. A run in a plain environment still ships
every app. `WorkflowJob.provider` is required.
