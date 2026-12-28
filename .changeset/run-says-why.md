---
"shiplane": minor
---

When a run on GitHub Actions stops, its page says why and what to do next: nobody has to open the
log. `shiplane doctor` also warns early about two paths that would reach users by accident: packages
with a required test step, and two steps that ship to the same place.
