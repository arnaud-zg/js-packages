---
"shiplane": patch
---

**A package nothing deploys goes with the app, on a path that starts at preview too.** With
`releasePath: preview-first`, a run that named an app on preview left its packages behind: they
waited, as "its releases do not start at preview". They now get their version, tag and changelog in
the same release as the app.

A dry run now also makes the last check of the real run: it stops when the release would move a unit
nobody named. It no longer says that a package nothing deploys would ship.
