---
"shiplane": minor
"@shiplane/git": minor
"@shiplane/github": minor
---

**Users get the exact version that was tested, even when `main` moved on.** A version is made once,
at the first required step. `shiplane promote` ships that same tag to the next one, so nobody has to
freeze `main`.

```sh
pnpm shiplane                       # 1.3.0 to preview
pnpm shiplane promote               # the same 1.3.0 to production
pnpm shiplane promote site@1.2.0    # back to 1.2.0
```

Want early versions too? A step written `{ name: "rc", optional: true }` gets a temporary
`1.3.0-rc.0`: it never blocks a release and is never promoted. Release notes now come out once users
have the version, and cover the versions they skipped.

Pull requests: #159, #284, #320, #439
