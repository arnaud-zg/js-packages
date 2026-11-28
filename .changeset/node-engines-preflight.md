---
"shiplane": patch
---

A release checks each runtime on PATH (Node.js for now) against what the repository, the picked
units and their direct dependencies ask of it (`engines.node`) before it builds, and stops with
which one needs which version.
