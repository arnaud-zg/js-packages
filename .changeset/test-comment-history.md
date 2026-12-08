---
"shiplane": minor
"@shiplane/github": patch
---

A test release's pull request comment keeps the earlier builds: folded under **Earlier test
versions**, one short row per commit with its version, newest first (the 30 newest). Your own
template takes `{history}`. `upsertComment` also takes a function, given the comment it replaces.
