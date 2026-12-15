---
"shiplane": minor
"@shiplane/cloudflare-pages": minor
"@shiplane/eas": minor
"@shiplane/fly": minor
"@shiplane/github": minor
"@shiplane/github-pages": minor
"@shiplane/npm": minor
---

**One way to release, for apps and packages.** Write your path once, run `shiplane` to ship what is
new, then `shiplane promote` until it reaches your users. To try a branch first, run `shiplane try`.

| Gone                                   | Use instead                                     |
| -------------------------------------- | ----------------------------------------------- |
| `deployApps`, `publishPackages`        | `releasePath: ["staging", "production"]`        |
| `testRelease`, `shiplane test-release` | A step of the path, or `shiplane try`           |
| `testComment`                          | Nothing: one comment format                     |
| `shiplane prune-snapshots`             | Nothing: `shiplane try` offers to clean         |
| `--channel`                            | `--to`; `shiplane ship` still takes `--channel` |

An old key or command stops with the line to write in its place. Release comments now always say
which environment a version reached.

For plugins: adapters lose `tags`, `contents` and `inspect`, and a feature's `check` receives the
steps of the path as `environments`.
