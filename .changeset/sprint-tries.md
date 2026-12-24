---
"shiplane": minor
"@shiplane/git": minor
"@shiplane/github": minor
---

Give each sprint its own address, and stop cleaning up by hand. With
`tries: { name: "last-part", removeOn: "preview" }`, the branch `team/game/sprint-05` is tried at
`sprint-05.<site>`, and the release that brings its merged code to `preview` takes it down. A tag is
now tried under its version. A run never replaces the address of another branch that is still open.
