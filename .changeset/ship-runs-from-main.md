---
"shiplane": patch
"@shiplane/github": patch
---

A ship through CI runs the default branch's `ship.yml` and checks out its release tag, so a later
merge cannot change what ships, and a fix to the workflow reaches tags cut before it.
