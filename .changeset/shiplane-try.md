---
"shiplane": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/fly": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

`shiplane try` ships a temporary version of your branch, packages and apps. A package goes out under
the branch's npm tag. Cloudflare Pages and GitHub Pages give each branch its own address. Other
hosts use the place the unit file names `try`, one branch at a time, and shiplane asks before it
replaces another one. It offers to remove the tries of merged branches, and a try can never be
promoted.

`@shiplane/fly` now passes `--app`, so the Fly app always is the one in the unit file, even when two
steps share one `fly.toml`.
