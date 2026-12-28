# ADR-006: One version per release

[🏠 Home](../../../README.md) · [📚 Docs](../../README.md) · [🧭 Decisions](./README.md) ·
**ADR-006**

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes:** part of [ADR-003](./ADR-003-one-release-path.md): test versions until the last
  step, and consent to skip an optional one

## Context

[ADR-003](./ADR-003-one-release-path.md) gave every step before the last a test version, such as
`1.3.0-staging.0`, and made the real one, `1.3.0`, at the last step. Two problems came from that:

- **A merge blocked the release.** The last step took what `main` held, so it only opened when the
  step before had run that exact code. Anyone who merged after a preview sent it back to preview.
- **Users got another build than the one tested.** Its code came from a later commit, the one the
  release PR made.

## Decision

- **A version is made once, at the first required step.** The release PR opens there, uses the
  changesets and gets the tag `site@1.3.0`.
- **`shiplane promote` ships that same tag** to the next required step, whatever `main` holds since.
  When `main` moved on, it ships from a checkout of the tag.
- **What is ready is what the step before runs now**, unless a later step had that version already.
  So a version users went back from is never offered again.
- **A person names a version to pick it, or to go back:** `shiplane promote site@1.2.0`.
- **An optional step is temporary.** It ships a test version, `1.3.0-rc.0`, and leaves the
  changesets pending. It is never promoted and never blocks. Skipping one is said, not asked.
- **`autoRelease` means a run may release to that step alone.** At the first required step it makes
  the version. At a later one it promotes the tag that is ready.
- **One tag per version.** GitHub deployments say which step runs it, as ADR-003 decided. A tag per
  step would repeat them, and could disagree.

The rest of ADR-003 stands: one path for apps and packages, required steps never skipped, and
deployments as the source of truth.

## Consequences

- Each release to a required step uses a version number. When `1.3.0` fails there, the fix is
  `1.3.1`, and users never see `1.3.0`.
- Release notes and the GitHub Release come out as the version ships to users, just before the
  deploy: if it fails, they stay, and the same version ships again. They cover the versions users
  skipped.
- Every step builds the tag again, with its own settings: same code, another build.
- A required step before users gives a package its real version early. On npm, a range such as
  `^1.2.0` can then install it, so a package's test steps stay optional.
- An rc cannot become the release: npm cannot rename a version. `1.3.0` is made from `main`.
- A config stays valid. A unit in the middle of a release goes through its first step once more.

## Going back on npm from GitHub Actions

npm lets a run move a dist-tag such as `latest` once
[**Allow npm dist-tag**](https://docs.npmjs.com/trusted-publishers) is ticked in the package's
trusted publisher. It is off by default. Without it the move fails and `latest` stays where it is;
from a person's terminal it works. No real run has done it here yet.
