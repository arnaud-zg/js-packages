---
"shiplane": patch
"@shiplane/github": patch
---

Things picked for different steps all start in one run. The release to your users waited until the
CI run of the test step was over or left, so stopping shiplane there meant it never started, and
nothing said so. Each step now starts right after the one before, and their CI runs are followed
together at the end. A test run that fails on CI no longer stops the release of something else to
your users; one that can't start, or fails on your machine, still does.

CI pipeline adapters may say when a run ended, with `endedAt` in `runDetail(run)`.
