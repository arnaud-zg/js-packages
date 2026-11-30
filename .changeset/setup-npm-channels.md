---
"shiplane": minor
"@shiplane/github": minor
"@shiplane/npm": patch
"@shiplane/cloudflare-pages": minor
"@shiplane/github-pages": minor
"@shiplane/git": patch
"@shiplane/eas": minor
"@shiplane/fly": minor
---

Say how a repository releases, with environment names of your own: `deployApps` promotes apps
(`promote: [{ from: "preview", to: "production" }]`), and `publishPackages` lists the npm channels
(`["nightly", "beta", "rc", "latest"]`). Both are optional. `shiplane setup` asks for the names or
takes `--environments`, EAS uses them as profiles and channels, and Cloudflare Pages takes
`secretsIn`.
