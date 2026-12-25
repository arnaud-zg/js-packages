---
"shiplane": minor
"@shiplane/github": minor
---

Breaking: **users get the exact version that was tested, even when `main` moved on.** A version is
made once, at the first required step of `releasePath`. `shiplane promote` then ships that same tag
to the next one, so nobody has to freeze `main`.

```sh
pnpm shiplane                       # 1.3.0 to staging
pnpm shiplane promote               # the same 1.3.0 to production
pnpm shiplane promote site@1.2.0    # back to 1.2.0
```

| Before                                        | Now                                                          |
| --------------------------------------------- | ------------------------------------------------------------ |
| A required step got `1.3.0-staging.0`         | It gets `1.3.0`                                              |
| A merge after staging blocked production      | It waits for the next version                                |
| An optional step could be promoted            | It is a temporary test: release from `main` instead          |
| `autoRelease` stopped a run when `main` moved | A run ships the tag that is ready                            |
| Release notes came with the tag               | They come once users have it, with the versions they skipped |

Your config stays valid. For a unit in the middle of a release, run its first step once more.
