---
"@shiplane/github": minor
---

`releaseComments()` takes `commentOnReleasesTo`, the steps whose releases post comments, such as
`["rc", "production"]`: these and no other. A pull request keeps one comment for its test versions,
a table edited at each step, and gets a new one when your users have it. Issues only hear at the
last step. Unset, only the last step comments, and a test version says why nobody was told.
