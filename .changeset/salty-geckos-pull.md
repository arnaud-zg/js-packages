---
"shiplane": minor
"@shiplane/changesets": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/git": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

**For plugin authors.** `shiplane/plugin` exports the helpers the first-party plugins use, and a
plugin can export a `catalog` of its adapters and options, for the YAML editor completion. A feature
can check its options when the config loads, with `check({ environments })`, and a requirement can
be `optional` or fix itself.

Breaking for your own adapters: they lose `tags`, `contents` and `inspect`, receive the steps as
`flow`, and `deployments` takes the destinations to read.

Pull requests: #77, #291, #296
