---
"shiplane": patch
"@shiplane/github": patch
---

The page of a ship on GitHub Actions says what each step does:
`Download the repository at api@1.2.0`, then `Check, then ship to fly/production`. A dry run says
`Only show what would ship to fly/production`. `shiplane setup` writes these names in a new
`ship.yml`; in one you have, add a `name:` to its steps.
