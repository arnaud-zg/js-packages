---
"shiplane": minor
"@shiplane/git": minor
---

Once main moved past a tag, this machine is offered again for it: picked, or with `--via local`, the
tag is checked out in a folder of its own, installed with its frozen lockfile, shipped from there
and the folder removed, even after a failure. Without a terminal and without `--via local`, a tag
main moved past still ships through the CI pipeline. The source control port gains an optional
`checkoutAt(ref)`; `@shiplane/git` does it with `git worktree`. EAS apps keep their own rule.
