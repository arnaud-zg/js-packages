---
"shiplane": minor
"@shiplane/github": minor
---

A requirement can be `optional`: when it still fails, the release says so with its fix and goes on.
`project-board` marks its checks optional, so a board that is not ready, after a no, a failed sync
or an expired token, never stops a release; a status missing after the ship is said at the end with
its fix.
