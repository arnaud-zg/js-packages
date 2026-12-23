---
"shiplane": minor
"@shiplane/github": minor
---

`autoMerge: true` in `releaseFlow` (or under `flow` in `shiplane.yml`) merges each pull request
shiplane opens without a review, once the code host allows it: required checks are waited for. Off
by default: a person merges.

For plugins: a code host adapter now has `mergeUnattended`, which merges with nobody watching or
says why it cannot yet.
