---
"shiplane": minor
"@shiplane/npm": minor
---

Every picked unit builds before a release opens its PR, tags or publishes: with the config's
`prepare`, or its own build when it is missing or older than its sources. A failed build stops the
release with nothing written, and so does a Node.js older than `engines.node` asks.
