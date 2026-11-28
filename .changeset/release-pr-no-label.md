---
"shiplane": minor
"@shiplane/github": minor
---

A release PR carries the labels the config's `prLabels` names, and none when it names none. Before,
every release PR got `type: chore`, made in the repository if it was missing. To keep it, set
`prLabels: ["type: chore"]`.
