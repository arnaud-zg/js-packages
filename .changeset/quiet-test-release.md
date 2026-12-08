---
"shiplane": minor
"@shiplane/npm": minor
---

`shiplane test-release` is quiet and one write per package. A snapshot publishes under its branch's
npm tag and keeps it until `prune-snapshots` finds it old, so it no longer removes a `snapshot` tag
after each publish: half the writes that need a one-time code, and no tag left behind when npm is
slow to show it. The run shows a build line and a publish line; a command's output shows only when
it fails. The summary gives each package's files and unpacked size, as npm shows them. A failure
says what npm's error means and the command that fixes it (`npm login`, `npm owner ls <name>`,
`npm whoami`), which packages npm already has, and how to run it again. A one-time code shows as `*`
as you type it, only the newest digit in clear.
