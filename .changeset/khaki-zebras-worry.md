---
"@maturity-score/github": patch
---

`maturity-score pr` opens its pull request through GitHub's REST API, so it works where GraphQL is
blocked or a proxy holds the token, such as a cloud agent session. It checks that `gh` can read the
repository, not `gh auth status`. `githubPullRequests({ repo })` names the repository when the
remote is not on github.com.
