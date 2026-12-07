---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/github": patch
---

An npm publish or tag move from this machine is recorded in GitHub Deployments under its environment
or test channel, as a GitHub Actions run already is: the release tag, or the commit a test release
came from. Inside the ship action's job, which GitHub already records, shiplane adds no second
record; a record GitHub refuses only warns, since the package is out either way.
