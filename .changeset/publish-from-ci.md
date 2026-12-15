---
"shiplane": minor
"@shiplane/github": minor
"@shiplane/git": minor
---

Ship from GitHub Actions: `shiplane setup` writes a `ship.yml` that runs shiplane's `ship` action,
pinned to the installed version and given only the secrets your adapters read. Its `destination`
input says where it ships, such as `fly/production`, `npm/production` or `fly/try` for a branch. It
sets up npm, pnpm or yarn and caches `node_modules`. `shiplane doctor` keeps it in step, and the
`setup-node-project` action sets up any other workflow in one step.
