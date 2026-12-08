---
"shiplane": patch
"@shiplane/npm": patch
---

A publish npm stops with `EOTP` (the account wants a one-time code) now says nothing was published,
instead of only `pnpm exited with 1`. A test release then offers to publish from GitHub Actions,
which signs in without a code; a release, or a no, names `--via ci`. A `Command` can set
`asksForCode` to the word its errors carry, and `Shell.attach` takes an `errors` option that reads
what a command writes to stderr while it still shows.
