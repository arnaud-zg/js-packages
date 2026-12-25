---
"shiplane": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/git": minor
"@shiplane/github": minor
---

**Release from GitHub Actions alone.** `shiplane setup` writes a `ship.yml`: choose the apps and the
step, and the run does the rest. A step written `{ name: "preview", autoRelease: true }` lets a run
make the version, merge its release PR and ship it with nobody watching.

Each platform keeps its own secrets, in a GitHub environment such as `fly/production`. One app that
fails never stops the others, and a run that stops says why and what to do next on its page.
`via: "ci"` in the config stops the question about where to ship from.

Pull requests: #85, #111, #173, #219, #253, #352, #379, #425, #426, #430, #431, #432, #434, #441
