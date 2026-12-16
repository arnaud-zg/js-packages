---
"shiplane": minor
---

`shiplane` asks what to release and where in one tree, by folder. Packages that always release
together are under each other, and picking one picks them all. Ticking something opens its steps
right there, with none selected, so each thing can go to its own step.

The tree also holds what a step already runs, so `shiplane` takes it to the next step.
`shiplane promote` is now the shortcut to your users: the same tree, with only what can go to the
last step. To reach a step before it, run `shiplane`, or name it with `--to <step>`.

For plugins: `multiselectGroups` takes no initial selection and answers with `{ value, step }`.
