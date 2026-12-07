---
"shiplane": minor
"@shiplane/git": minor
"@shiplane/eas": minor
---

This machine ships only its checkout: a mobile release retried after main moved past its tag now
runs through GitHub Actions, which checks out the tag, and this machine says `main moved past it`
instead of building in a temporary worktree. `Job.from` and `SourceControlPort.addWorktree` /
`removeWorktree` are gone.
