---
"shiplane": minor
"@shiplane/github": minor
"@shiplane/npm": minor
"@shiplane/fly": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/github-pages": minor
---

No ship without its record. Each one is saved as a GitHub deployment before it starts, with its
unit, version, target and address. The next run checks a ship still in progress: its GitHub Actions
run first, then npm or EAS, else it asks you. It no longer counts as failed after an hour. When
GitHub deployments cannot be read or saved, nothing ships.
