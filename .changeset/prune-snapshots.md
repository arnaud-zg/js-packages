---
"shiplane": minor
"@shiplane/npm": minor
---

`shiplane prune-snapshots` removes the npm tags old snapshots left: 30 days and older by default
(`--older-than <days>`). It never touches `latest`, a numbered channel or a tag of yours, and the
versions stay installable by number. `--dry-run` lists them first.
