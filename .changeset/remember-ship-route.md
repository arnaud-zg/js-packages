---
"shiplane": minor
"@shiplane/github": patch
---

Say once how your apps ship: `via: "ci"` or `via: "local"` in the config stops the "CI or this
machine?" question on every ship. `--via` still wins for one run, and `--via github` is now
`--via ci`, whatever CI pipeline fills it.
