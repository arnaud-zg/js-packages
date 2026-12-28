---
"shiplane": minor
"@shiplane/changesets": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/git": minor
"@shiplane/github": minor
"@shiplane/npm": minor
---

**Problems show before anything is written.** Everything picked builds first, and each tool's
version is checked. One that is missing or too old stops the release, with the command that fixes
it. When your Node.js does not fit `engines.node`, shiplane builds with an installed one that does.
`--dry-run` prints every command and runs none.

Pull requests: #84, #175, #217, #223, #295, #398
