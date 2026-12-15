---
"shiplane": minor
"@shiplane/fly": patch
---

A unit file's `secrets:` lists the secrets an app's own scripts read in CI, which `ship.yml` passes
beside the ones your adapters need, Fly `buildSecrets` included. `shiplane doctor` asks before it
drops a secret `ship.yml` passes, no by default, and `--yes` never does it.
