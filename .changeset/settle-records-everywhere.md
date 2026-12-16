---
"shiplane": minor
"@shiplane/npm": minor
---

Every command settles the ships an earlier run left in progress, on every destination of the release
path, older ones included. A staged version npm no longer holds, refused or never uploaded, now
closes its deployment as failed and the same version is offered again, unasked, from ten minutes
after the upload; one that still waits says since when, and a wait of more than a week gets a yellow
`!`. `shiplane doctor` gains a Records section that lists each such ship with what to run about it,
and asks nothing. For a plugin: `progress` may answer `unknown` when the platform cannot list what
it holds, and `absent` now means it is sure.
