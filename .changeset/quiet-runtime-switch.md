---
"shiplane": patch
---

The Node.js check before a release is quiet when it passes, including when it switches to an
installed version that fits; a Node.js version or range it cannot read prints a warning and the
release goes on; no installed version that fits stays an error.
