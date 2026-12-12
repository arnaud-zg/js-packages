---
"shiplane": minor
"@shiplane/github": minor
---

A test release, on `nightly` to `rc`, now runs the features once it publishes: `project-board` moves
the issues it carries, such as to a prerelease status, and `release-comments` waits for the release.
Before it publishes, the features' checks run and print what is off, such as a status missing on the
board, then offer their fix. `projectBoard` in a TypeScript config takes the same options as YAML,
with the same defaults, and finds its project and `SHIPLANE_PROJECT_TOKEN` itself.
