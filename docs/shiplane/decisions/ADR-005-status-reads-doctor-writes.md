# ADR-005: `status` reads, `doctor` writes

[🏠 Home](../../../README.md) · [📚 Docs](../../README.md) · [🧭 Decisions](./README.md) ·
**ADR-005**

- **Status:** Accepted
- **Date:** 2026-12-18
- **Supersedes:** part of [ADR-004](./ADR-004-records-settled-by-every-command.md): `status` no
  longer settles records

## Context

[ADR-004](./ADR-004-records-settled-by-every-command.md) had every command close the records it
could, `status` included. So a command people run to look also wrote to GitHub. It was not clear
which command to run to fix a deployment, and `status` needed a token that can write deployments.

## Decision

- **`status` reads only.** It asks each platform how a ship turned out and shows that. It writes
  nothing to GitHub. When GitHub still shows a ship in progress that ended, `status` says how many
  and names `shiplane doctor`.
- **`doctor` writes.** It records each ship that ended, a success or a failure, as before.
- **A ship still records first.** `shiplane` and `promote` record what ended before they ship, as
  before: they must know what is in progress.

The rest of ADR-004 stands: nothing runs on a schedule, and `watch: true` waits for an approval.

## Consequences

- After an approval, `status` shows the version out, but GitHub stays behind until `doctor` or the
  next ship runs.
- `status` works with a token that can only read deployments.
- `status --json` carries `behind`, the number of deployments GitHub has not caught up on.
