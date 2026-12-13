---
"@shiplane/github": patch
---

On a CI runner without `SHIPLANE_PROJECT_TOKEN`, `project-board` says in the run's log that the
board was not moved, with the fix, instead of skipping it silently. A ship that moves nothing stays
quiet.
