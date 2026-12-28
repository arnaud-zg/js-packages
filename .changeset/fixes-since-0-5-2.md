---
"shiplane": patch
"@shiplane/changesets": patch
"@shiplane/cloudflare-pages": patch
"@shiplane/eas": patch
"@shiplane/fly": patch
"@shiplane/git": patch
"@shiplane/github": patch
"@shiplane/github-pages": patch
"@shiplane/npm": patch
---

Fixes:

- Reading what each step runs is several times faster.
- A default branch named `master` works.
- Workspace patterns such as `products/*/apps/*` are read in full.
- A changeset that names its packages without quotes counts.
- Picking a package releases only that one, and releasing an app leaves alone those that share no
  code with it.
- A run that shipped nothing no longer looks like a success.
- A release stopped between tagging and pushing goes on by itself, and a failed ship keeps its tag.
- An unexpected error is one line, not a stack trace: `DEBUG=1` shows it.
- npm, Fly and EAS: a notice printed before their answer no longer breaks a ship, and an
  over-the-air update ships from a CI runner.
- The published JavaScript is 32% to 52% smaller, and plugins accept later patches of `shiplane`.

Pull requests: #73, #78, #154, #159, #186, #212, #215, #283, #326, #345, #346, #365, #396, #399,
#406, #408, #429, #433
