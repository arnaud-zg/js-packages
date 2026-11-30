---
"shiplane": minor
"@shiplane/github": minor
"@shiplane/git": minor
---

Ship from GitHub Actions: `shiplane setup` writes a `ship.yml` that runs shiplane's `ship` action,
pinned to the installed version and given only the secrets your adapters read. `shiplane doctor`
keeps it in step, and the `setup-node-project` action sets up any other workflow in one step.
