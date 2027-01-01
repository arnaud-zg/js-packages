# ADR-004: Records are settled by every command, never by a scheduler

[🏠 Home](../../../README.md) · [📚 Docs](../../README.md) · [🧭 Decisions](./README.md) ·
**ADR-004**

- **Status:** Accepted; `status` no longer settles records, see
  [ADR-005](./ADR-005-status-reads-doctor-writes.md), and a staged version no longer shows in
  progress on GitHub, see [ADR-007](./ADR-007-staged-is-a-success-on-github.md)
- **Date:** 2026-12-16

## Context

A ship that a person finishes by hand, such as a version staged on npm for approval, leaves its
GitHub deployment in progress until something closes it. Nothing told shiplane when the person
approved or refused: npm sends no webhook for a staged version, and a staged version never expires.
A record stayed open for days, and a refused version was reported as waiting for ever, because "the
platform has nothing" was read as "still waiting".

A scheduled `shiplane status` workflow on GitHub Actions was considered: it would close the records
on its own, within the hour. It was excluded. The repository runs no check workflow at all, to spend
no CI minutes, and a workflow that signs in to npm on a schedule is one more token to keep safe for
a job that only matters right after someone acted.

## Decision

- **Every command settles the records it can.** `shiplane`, `promote`, `status` and `doctor` each
  look at every ship left in progress on every destination of the path, older records included, and
  close what is sure: a success once the platform has the version, a failure once the run failed or
  the platform is sure the upload is gone.
- **The platform says how sure it is.** `progress` answers `deployed`, `running`, `failed`, `absent`
  when it is sure it holds nothing, or `unknown` when it cannot say, such as npm with a token that
  cannot list staged versions. Only `absent` closes a record as refused, and only from ten minutes
  after the upload, so a staging still under way is never failed.
- **A person is asked only by the commands that ask.** `shiplane` and `promote` ask when nothing can
  tell; `status` and `doctor` never do, and `doctor` names the command to run instead.
- **A ship waits for its own approval when told to.** With `watch: true`, at a terminal and off a
  runner, a ship polls the platform every 20 seconds for up to ten minutes after it uploads for
  approval, and closes the record itself. Ctrl-C or the ten minutes leave it to the next command.
- **Nothing runs on a schedule.**

## Consequences

- A record can stay open between two commands. Whichever runs next closes it; `doctor` says how long
  each one has waited and flags a wait of more than a week.
- A plugin that never answers `unknown` keeps working: its `absent` is read as sure, as before.
- A refused version is offered again by the next ship, unasked, instead of being reported as
  waiting.
- No workflow, token or CI minute is spent on records. The cost moves to the person: a record only
  closes when someone runs a command, so an approval nobody follows up stays open until then.
