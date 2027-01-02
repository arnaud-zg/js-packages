---
"shiplane": minor
---

**A GitHub Actions run releases a changeset whole.** Naming one app of a changeset released that app
alone: the packages beside it shipped inside the app, while their versions and changelogs stayed
behind. Now the units named in the same changeset go too, and so do the ones they use. The run says
each. An app that ships to another destination waits for its own run.

A run no longer fails with `No unreleased changesets found` when only a package the app uses
changed.
