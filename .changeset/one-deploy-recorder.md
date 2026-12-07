---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/github": minor
---

A ship from this machine now shows in GitHub Deployments like one from GitHub Actions: in progress,
then succeeded or failed (Ctrl-C included), linked to the Actions run when there is one. A local npm
publish or tag move shows there too, under its environment or test channel. On Actions, GitHub keeps
recording the ship job itself, so shiplane adds no second record for a package. A record a stopped
run left in progress for over an hour is marked failed by the next ship. `CodeHostPort` gains
`startDeployment`, `finishDeployment` and `closeAbandonedDeployments`; `CiPipelinePort` gains
`runUrl` and `recordsThisRun`.
