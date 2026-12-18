---
"maturity-score": minor
"@maturity-score/git": minor
"@maturity-score/github": minor
---

`maturity-score pr` plays a round and opens a pull request of `.maturity-score/` alone, apart from
any release. Set `pullRequests: githubPullRequests()` from `@maturity-score/github` in the config;
`git()` from `@maturity-score/git` pushes the round on its own branch. A version control that only
reads still works: `changes`, `currentBranch` and `pushBranch` are optional.
