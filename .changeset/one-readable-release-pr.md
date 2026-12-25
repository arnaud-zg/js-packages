---
"shiplane": minor
"@shiplane/changesets": minor
"@shiplane/github": minor
"@shiplane/npm": minor
---

**Release PRs, notes and comments people can read.** A release has one short PR, and its title names
what ships. Shape the notes with presets such as `lines.whatsChanged` and `headings.impact`, and the
comments on pull requests with `releaseCommentPresets`. `commentOnReleasesTo` picks which steps
comment. `version` can run several commands in order.

A release PR no longer gets the `type: chore` label: set `prLabels: ["type: chore"]` to keep it.

Pull requests: #82, #189, #190, #201, #211, #222, #300, #328, #338
