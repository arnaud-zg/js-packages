---
"shiplane": minor
"@shiplane/npm": patch
"@shiplane/fly": patch
"@shiplane/cloudflare-pages": patch
"@shiplane/github-pages": patch
"@shiplane/github": minor
---

Each deploy is recorded under `<provider>/<environment>`, such as `fly/production` or
`npm/production`, naming its tag, from a laptop and from GitHub Actions alike: a repository shipping
with several platforms shows each on its own row of GitHub Deployments. Records written before under
the plain environment name still count: nothing deploys again. The `ship.yml` shiplane writes sets
`deployment: false`, so GitHub adds no record of its own beside shiplane's; set it in a `ship.yml`
written before. `CiPipelinePort.recordsThisRun` and `SHIPLANE_DEPLOYMENT_RECORDED` are gone.
