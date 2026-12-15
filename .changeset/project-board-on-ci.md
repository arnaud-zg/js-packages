---
"@shiplane/github": patch
"shiplane": patch
---

`project-board` moves issues from a CI runner too, when `SHIPLANE_PROJECT_TOKEN` holds a classic
token with the `project` scope: only the board's `gh` calls use it. The ship action takes it as an
input, and `shiplane doctor` asks for it. Without it, the run's log says the board was not moved,
with the fix.
