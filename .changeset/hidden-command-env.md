---
"shiplane": minor
"@shiplane/github": patch
---

A command can take `hiddenEnv`: variables passed when it runs, never shown. The board's settings and
its token travel there, so a prompt reads `Run shiplane-project-board sync now?` instead of a long
JSON line, and a hint to fix the board says `shiplane doctor`.
