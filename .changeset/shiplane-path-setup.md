---
"shiplane": minor
"@shiplane/github": minor
---

`shiplane setup` asks one question about releases, the steps they go through, writes `releasePath`
and prints it back. `ship.yml` then offers the same kind of destination for apps and packages, such
as `npm/staging`, and `npm/try` for a branch. `shiplane doctor` warns when an app's `try` is the
same place as one of its steps.
