---
"@shiplane/changesets": minor
---

`version` takes a list of commands as well as one, such as a data refresh before
`changeset version`. They run in order with the same GitHub sign-in; the first that fails stops the
release and names its step: `version step 2 of 3 (pnpm data:refresh) exited with 1`.
