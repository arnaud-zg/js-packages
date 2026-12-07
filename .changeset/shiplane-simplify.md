---
"shiplane": patch
"@shiplane/github": patch
"@shiplane/npm": patch
---

Internal simplification: duplicated release, setup and adapter code now lives in one shared helper
each. Commands, flags, prompts, printed text and exports are unchanged.
