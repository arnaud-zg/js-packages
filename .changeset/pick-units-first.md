---
"shiplane": minor
---

A unit that failed on a step, or has newer changes on main, no longer holds back the promote of the
others. When units that release together stopped part way, running `shiplane` again ships only those
left, at the same version.
