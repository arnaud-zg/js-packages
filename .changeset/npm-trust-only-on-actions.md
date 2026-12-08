---
"@shiplane/npm": minor
---

On GitHub Actions, npm trusted publishing is the only supported way to publish: a job without
`id-token: write`, or signed in with an npm token alone, stops before anything is written and says
how to set trusted publishing up.
