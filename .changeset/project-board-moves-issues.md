---
"@shiplane/github": minor
---

`project-board` moves each issue a ship carries on a GitHub project: `onShip` names the status for
each environment, and can close an issue once every pull request naming it is live. The board's
statuses live in `shiplane.yml`: they are checked before a ship, and written when missing, keeping
every option's id.
