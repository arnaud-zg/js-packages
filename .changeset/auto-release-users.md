---
"shiplane": minor
---

Release to users from GitHub Actions alone: with `{ name: "production", autoRelease: true }` as the
last step of `releasePath`, one run of the Ship workflow naming apps tags the version their merged
release PR brought, publishes its notes, then ships it. It stops when a required step never ran that
code. A run that ships nothing now shows a warning on its page.
