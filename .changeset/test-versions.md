---
"shiplane": minor
"@shiplane/npm": minor
"@shiplane/github-pages": minor
---

A step of `releasePath` before the last ships a test version, such as `1.3.0-staging.0`, for apps
and packages alike. It is tagged and pushed first, changesets stay pending, and npm publishes it
under the step's name. Release notes ignore test versions.
