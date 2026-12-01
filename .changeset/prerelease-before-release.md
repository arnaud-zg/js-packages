---
"shiplane": patch
---

Versions compare by semver precedence: a prerelease comes before its release, so `1.0.0-beta.2` is
before `1.0.0`. Release notes link the last release, not a prerelease, as the one before, and
`compareVersions` from `shiplane/plugin` orders prereleases the same way.
