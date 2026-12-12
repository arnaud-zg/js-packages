---
"shiplane": minor
"@shiplane/github": minor
---

A requirement's check and fix can be run by shiplane itself instead of a command: a check returns
what is not met, and a fix carries what it does, asked as
`Create or update the statuses on acme/1 now?`. `project-board` uses them, so the
`shiplane-project-board` command is gone: nothing to link after an install, and no settings passed
through a variable.
