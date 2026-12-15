---
"shiplane": minor
---

`shiplane` and `shiplane promote` ask which units go before where they go, and list those that
cannot go greyed out, with why. A unit that failed on a step, or has newer changes on main, no
longer holds back the promote of the others. When units that release together stopped part way,
running `shiplane` again ships only those left, at the same version.
