---
"shiplane": minor
---

A release run opens one release PR, short enough to read. Its title names the apps and counts the
packages, `chore(release): web 2.1.0, api 1.4.0, mobile 3.0.0 with 24 packages`, so it stays within
commitlint's 100 characters and the commit keeps its hooks. The commit body is one `name old -> new`
line per unit. The PR body tables only what deploys or builds, lists release-only packages in one
collapsed list, and shows each app's notes collapsed, as written. Tags no longer depend on the
title: each unit is tagged on the release commit whose own `package.json` change moved it to that
version, and release commits already merged are still read by their title.
