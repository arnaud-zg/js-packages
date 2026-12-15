---
"shiplane": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

Breaking: **one way to release, for apps and packages.** Write your path once, run `shiplane` to
ship what is new, then `shiplane promote` until it reaches your users. To try a branch first, run
`shiplane try`.

| Before          | Now                                             |
| --------------- | ----------------------------------------------- |
| `shiplane plan` | `--dry-run`                                     |
| `--channel`     | `--to`; `shiplane ship` still takes `--channel` |
| `--via github`  | `--via ci`                                      |

Release comments now always say which environment a version reached.

For plugins: adapters lose `tags`, `contents` and `inspect`, and a feature's `check` receives the
steps of the path as `environments`.
