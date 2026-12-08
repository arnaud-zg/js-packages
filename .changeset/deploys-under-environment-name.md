---
"shiplane": minor
"@shiplane/github": minor
---

Each deploy is recorded under the plain environment name again, `production` or `latest`, the one
the ship job runs in, and its description names the provider that shipped it (`fly`, `npm`): a
repository keeps one GitHub environment per stage instead of an extra empty one per platform.
Records written as `<provider>/<environment>` still count, so nothing deploys again.
`CodeHostPort.startDeployment` takes an optional `description`.
