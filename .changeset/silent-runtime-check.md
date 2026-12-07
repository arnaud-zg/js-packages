---
"shiplane": patch
---

The Node.js check before a release prints nothing unless it stops the release. When the Node.js
version cannot be read, it switches to an installed version that fits instead of warning, and a
range it cannot read counts as met without a warning.
