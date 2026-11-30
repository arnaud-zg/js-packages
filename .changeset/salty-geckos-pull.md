---
"shiplane": minor
"@shiplane/github": minor
"@shiplane/git": minor
"@shiplane/npm": patch
"@shiplane/changesets": patch
---

For plugin authors: each plugin exports a `catalog` of its adapters and options, and
`shiplane/plugin` exports the helpers the first-party plugins use, such as `mustCapture`, `retrying`
and `registryDecision`. Ports name their own provider, so messages name GitHub only when the release
uses it.
