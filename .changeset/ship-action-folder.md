---
"shiplane": minor
"@shiplane/github": patch
---

Breaking: the ship action moved from `.github/actions/ship` to
`packages/shiplane/.github/actions/ship`. `shiplane setup` writes
`uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@<sha> # shiplane@x.y.z`. A
`ship.yml` pinned at the old path still runs its pinned commit, but Renovate no longer updates it:
run `shiplane doctor` to rewrite it to the new path.
