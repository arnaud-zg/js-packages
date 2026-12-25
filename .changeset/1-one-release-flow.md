---
"shiplane": minor
"@shiplane/changesets": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/git": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

Breaking: **one way to release, for apps and packages.** Write the steps a release goes through
once, in `releasePath`. `shiplane` ships what is new, `shiplane promote` takes it to your users, and
`shiplane status` says what each step runs and what to run next.

```ts
releasePath: ["preview", "production"];
```

| Before                         | Now                                                      |
| ------------------------------ | -------------------------------------------------------- |
| Always `preview`, `production` | Your own steps, in your order. Apps must name them       |
| `shiplane plan`                | `shiplane --dry-run`                                     |
| `--channel`                    | `--to`. `shiplane ship` still takes `--channel`          |
| `--via github`                 | `--via ci`                                               |
| `--yes` went to preview        | It stops when several are possible: name one with `--to` |

One run can send each app or package to its own step. A step can also ask for proof first with
`quests`, such as two days of testing.

**Upgrading takes a few minutes:** follow
[the upgrade guide](https://github.com/arnaud-zg/js-packages/blob/main/docs/shiplane/how-to-upgrade.md).

Pull requests: #87, #175, #182, #186, #318, #321, #324, #325, #328, #333, #334, #340, #342, #344,
#348, #350, #357, #368, #375, #376
