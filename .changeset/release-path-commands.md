---
"shiplane": minor
---

`shiplane` and `shiplane promote` follow `releasePath`, for apps and packages alike. They read what
each step runs and how your last release went, then suggest the one move that makes sense, or ask
when there is a real choice. `--to <step>` names the step yourself. A required step is never
skipped, an optional one only when you agree, and users only get code the step before ran.
`shiplane status` shows every unit on every step, and the next command.
