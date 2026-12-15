---
"@shiplane/github": minor
---

New feature `project-board` moves each issue a ship carries on a GitHub project: `onShip` names the
status for each environment, and can close an issue once every pull request naming it is live. A
ship moves an issue forward only. The statuses `onShip` names are checked before a ship and created
when missing; a status the config leaves out is never deleted.
