---
"@shiplane/changesets": patch
---

A changeset that names its packages without quotes, such as `web: minor` or `'@acme/api': patch`, is
now held back line by line: the held package's line waits and the others ship, where the whole file
used to be dropped. A pending changeset written that way also takes over from its package's commits.
