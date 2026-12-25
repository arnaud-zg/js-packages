---
"shiplane": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/fly": minor
"@shiplane/git": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

**Try a branch before it is merged, with `shiplane try`.** A package goes out under the branch's npm
tag. Cloudflare Pages and GitHub Pages give each branch its own address. Other hosts use the place
the unit file names `try`, one branch at a time. A try can never be promoted.

Finished tries go away by themselves: each release of a site removes those that are merged and
released, closed, or with no pull request for a week. `cleanTries: false` keeps them, and `tryName`
chooses the name.

Pull requests: #322, #429, #435
