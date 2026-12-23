---
"shiplane": minor
"@shiplane/git": minor
---

Release a preview from GitHub Actions alone: with `{ name: "preview", autoRelease: true }` in
`releasePath`, one run of the Ship workflow naming apps makes their test version and its tag, then
ships it. `shiplane doctor` gives `ship.yml` the right to push tags. Production stays manual.
