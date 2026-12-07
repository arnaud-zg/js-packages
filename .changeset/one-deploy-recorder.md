---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/github": minor
---

shiplane records every deploy and npm publish itself, from this machine and from a runner alike:
once a job ends, GitHub Deployments shows whether it succeeded or failed, linked to the Actions run
that did it. A local npm publish or tag move now shows there too, under its environment or test
channel: the release tag, or the commit a test release came from; a record GitHub refuses for a
package only warns. The `ship.yml` shiplane writes keeps its environment for secrets and rules with
`deployment: false`, so no ship shows twice. `CodeHostPort.recordDeployment` takes an object with
the outcome and an optional run link; `CiPipelinePort` gains `runUrl`.
