# ADR-007: A staged version is a success on GitHub

[🏠 Home](../../../README.md) · [📚 Docs](../../README.md) · [🧭 Decisions](./README.md) ·
**ADR-007**

- **Status:** Accepted
- **Date:** 2027-01-01
- **Supersedes:** part of [ADR-004](./ADR-004-records-settled-by-every-command.md): a version
  waiting for approval no longer leaves its GitHub deployment in progress

## Context

A version staged on npm kept its GitHub deployment in progress until someone approved it and ran a
command. The ship itself had ended, so GitHub showed work under way when nothing was running.

## Decision

- **Uploaded is a success on GitHub.** Its description says what is left: `Waits for you: …`.
- **Shiplane still reads it as waiting.** It finds that description on the newest status, so nothing
  is promoted or announced as out before the approval.
- **The next command records the end**, as before: a success with no description once approved, a
  failure once refused.

## Consequences

- A green deployment no longer proves the version is public: its description does.
- A refused version goes from success to failure on GitHub.
