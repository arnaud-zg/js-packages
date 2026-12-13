---
"@shiplane/github": patch
---

The GitHub project adapter declares `SHIPLANE_PROJECT_TOKEN` as a secret it needs, so
`shiplane doctor` no longer refuses a ship workflow that passes it, and asks a workflow that does
not to pass it.
