---
"shiplane": minor
"@shiplane/git": minor
"@shiplane/github": minor
---

Try each sprint at its own address, and stop cleaning up by hand. A try is now named after the end
of its branch: `product-team/online-shop/sprint-05` is at `sprint-05.<site>`, and `feat/login` moves
from `feat-login` to `login`. `tryName: "full-branch"` keeps the names of before, and a function
picks the part you want. Each release of a site removes its finished tries: merged and released,
closed, or with no pull request for a week. `cleanTries: false` keeps them. Run `shiplane doctor`
once: `ship.yml` needs `pull-requests: write` for this. A tag is tried under its version, and a run
never replaces the address of another branch that is still open.
