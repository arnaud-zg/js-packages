---
"@shiplane/github": minor
"shiplane": minor
"@shiplane/npm": minor
---

Pick how release comments read: `comment: releaseCommentPresets.standard` posts
`🎉 Included in **expo-native-guard 0.2.0**` with release notes and npm links, `.compact` the same
line alone, or write your own `{ pr, issue }` with `{versions}`, `{environment}`, `{prs}` and
`{links}`. Unset, the comment reads as before. A shipped version now carries its `name` and `page`
from its module, so a plugin never guesses either.
