---
"shiplane": minor
---

`shiplane` always asks which step a release goes to. Every step is in one list with what it got
last, and a note says where this version went last. None is selected for you.

**Scripts:** with `--yes` or no terminal, `shiplane` and `shiplane promote` never pick a step for
you. When several are possible they stop: name one with `--to <step>`.

For plugins: `previousOnStep` from `shiplane/plugin` gives the tag a test version follows on its
step.
