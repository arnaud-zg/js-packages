---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/github": minor
---

A ship from this machine now shows in GitHub Deployments like one from GitHub Actions: in progress,
then succeeded or failed (Ctrl-C included), linked to the Actions run when there is one. An npm
publish shows there too. `CodeHostPort` gains `startDeployment`, `resumeDeployment` and
`finishDeployment`; `CiPipelinePort` gains `runUrl`.
