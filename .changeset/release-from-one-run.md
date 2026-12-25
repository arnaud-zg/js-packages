---
"shiplane": minor
"@shiplane/github": minor
---

Release to users in one run: with `autoRelease` on the last step of `releasePath`, a run of the Ship
workflow naming apps now opens their release PR, merges it, tags it and ships it, when nobody merged
one before. Nobody reviews that PR: starting the run is the yes. It first checks that every required
step ran this code, that the env is there and that the build passes, and it never merges for a unit
it does not name. With `approval: "required"`, a person still merges.

On GitHub, tick **Allow GitHub Actions to create and approve pull requests** in the repository's
settings, and run `shiplane doctor` for the workflow's permissions.
