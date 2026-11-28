---
"@shiplane/eas": minor
---

A build can ship through the ship workflow, as an update already could: `shiplane ship` asks how,
and `--via ci` dispatches it. The first environment builds from its tag, the next ones from the
default branch, where promotion moved their version.
