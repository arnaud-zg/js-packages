---
"@shiplane/npm": patch
---

The staged publishing section says that `shiplane doctor`, or the next ship, turns a deployment
green once you approve, and `status` only shows it. A ship also waits for a version its CI run
staged, and a refused version closes with the reason `Refused on npm`.
