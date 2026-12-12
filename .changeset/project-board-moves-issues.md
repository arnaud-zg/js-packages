---
"@shiplane/github": minor
---

`project-board` moves each issue a ship carries on a GitHub project: `onShip` names the status for
each environment, and can close an issue once every pull request naming it is live. The board's
statuses live in `shiplane.yml`; `shiplane-project-board check` runs before a ship, and its fix
`sync` writes them, keeping every option's id.
