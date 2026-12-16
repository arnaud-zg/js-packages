---
"shiplane": patch
"@shiplane/npm": patch
---

`shiplane status` closes a ship left in progress that went out since, such as a staged npm version
you approved: its GitHub deployment becomes a success without running a release. It asks nothing,
ships nothing, and leaves anything not out yet as it is.
