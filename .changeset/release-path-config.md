---
"shiplane": minor
---

One key says how a release reaches your users: `releasePath: ["staging", "production"]`. The order
is the flow, the last step is where users are. A step is required unless it is written
`{ name: "testing", optional: true }`. A module with fewer steps names its own `releasePath`. A unit
file's value per environment may hold `try`, the one place a branch is tried. It loads from
TypeScript and YAML, and replaces `deployApps`, `publishPackages` and `testRelease`.
