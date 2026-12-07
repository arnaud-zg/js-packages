---
"shiplane": minor
"@shiplane/github": minor
---

shiplane is the one recorder of every deploy, on this machine and on a runner: each record opens in
progress, ends as succeeded or failed (Ctrl-C included), and links the GitHub Actions run that did
it. The `ship.yml` shiplane writes keeps its environment for secrets and rules with
`deployment: false`, and `shiplane doctor` offers that fix to one written before, so no ship shows
twice. `CodeHostPort.recordDeployment` is replaced by `startDeployment` and `finishDeployment`;
`CiPipelinePort` gains `runUrl` and `outdated`.
