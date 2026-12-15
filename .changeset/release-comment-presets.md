---
"@shiplane/github": minor
"shiplane": minor
"@shiplane/npm": minor
---

Pick how release comments read: `comment: releaseCommentPresets.standard` posts
`🎉 Released in **expo-native-guard 0.2.0**` with release notes and npm links, `.compact` the same
line alone, or write your own `{ pr, issue }` with `{versions}`, `{environment}`, `{prs}`, `{links}`
and `{packages}`. Packages released together at one version read as one,
`**shiplane 0.6.0** (+8 more)`. A shipped version now carries its `name` and `page` from its module,
so a plugin never guesses either.
