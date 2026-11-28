---
"shiplane": patch
---

A release PR that can no longer merge once another release PR from the same run merged is fixed in
place: its branch merges main keeping main's files, its apps are versioned again on top, and a plain
push updates the same PR.
