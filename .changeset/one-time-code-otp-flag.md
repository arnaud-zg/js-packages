---
"shiplane": patch
"@shiplane/npm": patch
---

A test release needs one npm one-time code, not one per package: every package is built and packed
first, then they publish back to back, and the temporary tags come off last, tried again while npm
catches up. When npm answers `EOTP`, a terminal asks for the code once and runs the same command
again; without one, the run says nothing more was published and names the same command with
`--otp <code>`. Releases and test releases take `--otp`, handed to every npm write in
`NPM_CONFIG_OTP`. A rerun counts a version npm already holds as published.

For plugins: a `Job` can split into `before` (no sign-in needed), `local` and `after` (tried again,
never fails the run); a `Command` can set `asksForCode` (`says`, `readsFrom`) and `alreadyDone`; and
`Shell.attach` takes an `errors` option that reads what a command writes to stderr while it still
shows.
