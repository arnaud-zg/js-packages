---
"shiplane": minor
"@shiplane/fly": patch
---

`shiplane doctor` no longer calls Fly `buildSecrets` secrets no adapter needs: ship.yml must pass
them. A unit file's `secrets:` lists the secrets an app's own scripts read in CI, which ship.yml
passes too. Dropping a secret ship.yml passes is now its own question, no by default, and `--yes`
never does it.
