---
"shiplane": patch
---

A version a CI run staged for approval, such as on npm, is now waited for at the terminal that
started the ship, as one staged from this machine already was. Once it is approved, its deployment
closes as a success, with no second run. When the run fails, nothing is waited for.
