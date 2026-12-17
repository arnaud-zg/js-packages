---
"shiplane": minor
---

A step of `releasePath` takes `quests`: what a version must meet before it goes there, such as
`testedFor({ days: 2, on: "rc" })` or any `maturity-score` quest. One not met says what is missing
and asks a person, no suggested; `--yes` and CI never pass it.
