# ADR-003: One release path

[🏠 Home](../../../README.md) · [📚 Docs](../../README.md) · [🧭 Decisions](./README.md) ·
**ADR-003**

- **Status:** Accepted, in part superseded by [ADR-006](./ADR-006-one-version-per-release.md)
- **Date:** 2026-12-15

## Context

Apps and packages had two ways to be released. Apps went through environments, with one config key
and one command. Packages went through npm tags, with two other keys and another command. Two ways
meant two vocabularies to learn, configure and maintain. And only apps left a record of every ship,
so nobody could say for sure which package version was tested where.

## Decision

- **One ordered list, `releasePath`**, for apps and packages. Its last step is where users are.
- **Three commands:** `shiplane` ships what is new, `shiplane promote` takes it to the next step,
  `shiplane try` ships a branch outside the path.
- **Test versions until the last step**, such as `1.3.0-staging.0`. Changesets stay pending until
  then.
- **A required step is never skipped**, and an optional one only when a person agrees.
- **GitHub deployments are the source of truth** for what each step runs. A ship that cannot be
  recorded does not start. Git tags name every version of the path.
- **Shiplane suggests the next move** from those records, and asks only when there is a real choice.

## Consequences

- `deployApps`, `publishPackages`, `testRelease`, `testComment`, `test-release` and
  `prune-snapshots` are gone. An old key stops with the line to write in its place.
- Git holds one tag per test version. Release notes and GitHub Releases ignore them.
- Every ship needs GitHub: when its deployments cannot be read or saved, nothing ships.
- The last version is built again, since npm cannot rename one. Only version files and changelogs
  differ from the tested code.
- One straight path, from the default branch: no forks, and no maintenance branch for an old major.
- A branch's place is one per app for now. The same key can take more later.
