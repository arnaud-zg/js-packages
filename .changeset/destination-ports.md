---
"shiplane": minor
"@shiplane/github": patch
---

Breaking, for adapter authors: a field holding `<provider>/<environment>` is named `destination`.
`CallerNeeds.environments` is `destinations`, and the code host's `startDeployment` takes, and
`closeAbandonedDeployments` returns, `destination`. `environment` stays for an environment, such as
`preview`.
