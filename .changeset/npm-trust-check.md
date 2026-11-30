---
"shiplane": minor
"@shiplane/npm": minor
---

On GitHub Actions, a ship checks npm trusts the workflow before it writes anything, and prints the
`npm trust` command to run instead of failing midway. Trusted publishing needs no npm secret.
