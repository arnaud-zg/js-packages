---
"shiplane": patch
"@shiplane/npm": patch
---

A version staged on npm counts as done: the next run asks npm, shows it with a green ✓ and what to
approve, and no longer asks if it was refused or offers it again. The question stays when npm does
not list it.
