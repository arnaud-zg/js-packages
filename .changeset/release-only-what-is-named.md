---
"shiplane": minor
"@shiplane/github": minor
---

**Release one unit alone with `--only`.** `pnpm shiplane --only` ticks only what you tick, and
`only` in the Ship workflow releases only the units you name. What is linked to them waits, its
changes still pending.

`shiplane setup` writes the `only` box in a new `ship.yml`. In one you have, add the input and pass
`only: ${{ inputs.only }}` to the action.
