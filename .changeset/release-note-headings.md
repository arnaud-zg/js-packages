---
"@shiplane/changesets": minor
"shiplane": minor
---

`changesetsVersioning()` and `commitsVersioning()` take `headings`, the name of each bump's section
in the release notes: `headings.impact` (`Breaking changes`, `Features`, `Fixes`), or your own
`{ major, minor, patch }`. In a shiplane.yml, `headings: impact`. Unset, changesets' `Minor Changes`
stays.
