---
"@maturity-score/github": patch
---

The GitHub quests take their token from `gh auth token` when neither `GITHUB_TOKEN` nor `GH_TOKEN`
is set, so `maturity-score` and `maturity-score pr` need no `GH_TOKEN=…` prefix with `gh` signed in.
