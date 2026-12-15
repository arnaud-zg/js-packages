---
"@shiplane/github": minor
---

`releaseComments()` takes `commentOnReleasesTo`, the steps whose releases post comments, such as
`["rc", "production"]`: these and no other. Each pull request gets one comment per step, and issues
only hear at the last one. Unset, only the last step comments, and a test version says why nobody
was told.
