---
"shiplane": minor
"@shiplane/npm": patch
"@shiplane/fly": patch
"@shiplane/cloudflare-pages": patch
"@shiplane/github-pages": patch
"@shiplane/github": patch
---

Each deploy is recorded under `<provider>/<environment>`, such as `fly/production` or `npm/latest`,
so a repository shipping with several platforms shows each on its own row of GitHub Deployments.
Records written before under the plain environment name still count: nothing deploys again.
