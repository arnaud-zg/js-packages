---
"@shiplane/github": minor
---

`project-board` now owns only the statuses `onShip` names: a sync creates or updates them and never
deletes a status the config leaves out, so the statuses people set by hand stay. `onMismatch` is
gone: a missing status is asked for at a terminal and created on a CI runner.
