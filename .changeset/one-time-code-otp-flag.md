---
"shiplane": patch
"@shiplane/npm": patch
---

A publish npm stops with `EOTP` (the account wants a one-time code) now says nothing was published,
instead of only `pnpm exited with 1`, and names the same command with `--otp <code>`. Releases and
test releases take `--otp`, handed to every npm write in `NPM_CONFIG_OTP`. A `Command` can set
`asksForCode` (`says`, the word its errors carry; `readsFrom`, the variable it reads a code from),
and `Shell.attach` takes an `errors` option that reads what a command writes to stderr while it
still shows.
