---
"shiplane": minor
---

`shiplane` always asks which step a release goes to when several are possible. Every step is in one
list with what it got last, and the one this version went to last is selected, so Enter goes on from
there. It used to go back to that step without asking.

**Scripts:** with `--yes` or no terminal, `shiplane` and `shiplane promote` no longer pick a step
for you. When several are possible they stop: name one with `--to <step>`.

For plugins: `previousOnStep` from `shiplane/plugin` gives the tag a test version follows on its
step.
