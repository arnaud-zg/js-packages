---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/changesets": patch
---

Publish numbered prereleases on a channel: `shiplane test-release beta` publishes `0.6.0-beta.<n>`
under the npm tag `beta`, at the next free number npm holds, unpublished ones skipped. A changesets
`fixed` group shares one number. `testRelease` gives each branch its channel, with the
`testReleases.nightly`, `.prerelease` and `.gitflow` presets, and `latest` stays the real release's.
