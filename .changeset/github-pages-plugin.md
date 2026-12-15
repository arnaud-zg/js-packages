---
"shiplane": minor
"@shiplane/github-pages": minor
"@shiplane/github": minor
---

New plugin `@shiplane/github-pages` ships a static site to GitHub Pages, from your machine or GitHub
Actions: your users' step goes to the site's root, every other step to a folder of its own such as
`/__preview/`, and the branch never holds your source. `variables` in the unit file names what the
build reads.
