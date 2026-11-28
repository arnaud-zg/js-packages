---
"@shiplane/git": patch
---

A release branch can merge main keeping main's files, so a release versioned again on top pushes
without force. With `allowReleaseForcePush: true`, shiplane can also offer to rebuild the branch
from main and force-push that one release branch, against the head it read, once the person
confirms.
