---
"shiplane": minor
"@shiplane/eas": minor
---

A mobile app's finished tries are now removed for you, as a site's are. Each release of the app
deletes the EAS branch of a try that is merged and released, closed, or with no pull request for a
week. `cleanTries: false` keeps them. `shiplane status` lists the tries on EAS too. Run
`shiplane doctor` once: `ship.yml` needs `pull-requests: write` for this.
