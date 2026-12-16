---
"shiplane": patch
---

`shiplane promote --yes` no longer promotes a version that does badly where it runs, such as an app
that crashes for too many people. It stops, says why and exits 1. In a terminal it still asks, with
no as the suggestion.
