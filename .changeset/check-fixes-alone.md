---
"shiplane": minor
"@shiplane/github": minor
---

A requirement whose fix needs no person (`fixAlone`) now runs that fix on its own where nobody
answers, on a CI runner or with `--yes`; at a terminal it is still asked. `project-board` marks its
sync so: a runner creates a missing status instead of stopping. A check whose command is not
installed now says `Command not found: <command>` instead of "Not signed in".
