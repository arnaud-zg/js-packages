---
"@shiplane/github": minor
"shiplane": minor
"@shiplane/npm": minor
---

`releaseComments()` takes a `comment`: a ready-made text, `releaseCommentPresets.standard`
(`🎉 Included in **expo-native-guard 0.2.0**` with release notes and npm links) or `.compact`, or
your own `{ pr, issue }` with `{versions}`, `{environment}`, `{prs}` and `{links}`. In a
shiplane.yml, `comment: standard`. Unset, the comment reads as before.

A shipped version now tells features the name people know it by and where to get it: `Shipped`
carries `name` and `page`, from its module. A package registry gives its page with `page()`; npm's
is the package's npm page.
