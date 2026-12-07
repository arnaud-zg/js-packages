---
"shiplane": minor
"@shiplane/git": minor
"@shiplane/github": minor
"@shiplane/fly": minor
"@shiplane/eas": minor
"@shiplane/changesets": minor
"@shiplane/npm": minor
---

Before a release or a ship runs anything, each tool its adapters run is checked for its version: one
missing or older than the adapter supports stops it, naming both versions and the command, and in a
terminal offers to run that command. Newer releases print one line, one command per installer, and
never stop it. `shiplane doctor` prints one line per tool. Adapters list them in a requirement's new
`tools` field: git 2.23.0, gh 2.21.0, flyctl 0.1.0, eas-cli 18.8.0, @changesets/cli 2.0.0 and pnpm
9.0.0 at least.
