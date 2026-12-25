---
"shiplane": minor
"@shiplane/github": minor
---

`shiplane doctor` says when GitHub does not let a run open the release PR, before a run finds out:
with `autoRelease` on the last step, it checks the setting **Allow GitHub Actions to create and
approve pull requests**. Doctor and the run's own error now link to the page with the box to tick.
