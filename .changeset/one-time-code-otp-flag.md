---
"shiplane": patch
"@shiplane/npm": patch
---

Publishing several packages needs one npm one-time code, not one per package: every package is built
and packed first, then they publish back to back. When npm answers `EOTP`, a terminal asks for the
code once and runs the same command again; without one, the run says nothing more was published and
names the same command with `--otp <code>`. Ctrl-C at the prompt does the same. A code you type
shows as `*`, only the newest digit in clear. A rerun counts a version npm already holds as
published. When npm refuses, the run says what its error means and the command that fixes it.

For plugins: a `Job` can split into `before` (no sign-in needed), `local` and `after` (tried again,
never fails the run); a `Command` can set `asksForCode` (`says`, `readsFrom`) and `alreadyDone`; and
`Shell.attach` takes an `errors` option that reads what a command writes to stderr while it still
shows.
