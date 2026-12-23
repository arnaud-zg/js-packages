# @maturity-score/git

## 0.8.1

### Fixes

- The workflow `maturity-score setup` writes is named `Refresh maturity scores`, and a round with no level-up is titled `refresh the maturity scores`. (https://github.com/arnaud-zg/js-packages/pull/424)
- Updated dependencies []:
  - maturity-score@0.8.1

## 0.8.0

### Features

- `maturity-score pr` updates a round's pull request that is still open, instead of opening another. (https://github.com/arnaud-zg/js-packages/pull/419)

### Fixes

- A round with no level-up is titled `refresh the maturity badges`, instead of `play a round`. (https://github.com/arnaud-zg/js-packages/pull/421)
- Updated dependencies [[`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e)]:
  - maturity-score@0.8.0

## 0.7.2

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)
- Updated dependencies [[`93dd0c7`](https://github.com/arnaud-zg/js-packages/commit/93dd0c72aba08e4ddcaad0d7d89465024959a727)]:
  - maturity-score@0.7.2

## 0.7.1

### Fixes

- The plugin accepts later patches of the package it plugs into, not only the exact version it shipped with. (https://github.com/arnaud-zg/js-packages/pull/408)
- Updated dependencies [[`89380fc`](https://github.com/arnaud-zg/js-packages/commit/89380fcfe94751ac5dee9c17910aeb8b25918166)]:
  - maturity-score@0.7.1

## 0.7.0

### Fixes

- Updated dependencies [[`07e1887`](https://github.com/arnaud-zg/js-packages/commit/07e1887b29dd21a2f1fcc4f660269086121ab216), [`01bdd46`](https://github.com/arnaud-zg/js-packages/commit/01bdd46787efb9aa28c2bd8651c86c221dc1d98f)]:
  - maturity-score@0.7.0

## 0.6.0

### Fixes

- Updated dependencies []:
  - maturity-score@0.6.0

## 0.5.0

### Features

- `maturity-score pr` plays a round and opens a pull request of `.maturity-score/` alone, apart from any release. Set `pullRequests: githubPullRequests()` from `@maturity-score/github` in the config; `git()` from `@maturity-score/git` pushes the round on its own branch. A version control that only reads still works: `changes`, `currentBranch` and `pushBranch` are optional. (https://github.com/arnaud-zg/js-packages/pull/390)

### Fixes

- Updated dependencies [[`c653c11`](https://github.com/arnaud-zg/js-packages/commit/c653c112f1391d2084aeaa321aebb083d1a2375b), [`870e07a`](https://github.com/arnaud-zg/js-packages/commit/870e07af4e9e809fe4f1d91aab2febd736b5448b), [`f358a84`](https://github.com/arnaud-zg/js-packages/commit/f358a84ea3017b43eb3ead06d19bd8baa037ce94)]:
  - maturity-score@0.5.0

## 0.4.0

### Features

- Breaking: git moves out of the core. `maturity-score` holds a `VersionControl` port (tags, remote, commit message), set by `versionControl` in `maturity-score.config.ts`; the new `@maturity-score/git` implements it with `git({ remote, commitMessage })`. `changelog` and the GitHub quests read tags and the remote through it, so a config using them adds `versionControl: git()`. `conventionalCommit({ type, scope, headerMax })` writes `chore(maturity): …` and keeps the header within 100 characters: when the level-ups do not fit, the header counts them and the body lists them. Without version control, `--message` and those quests throw and say how to set one. (https://github.com/arnaud-zg/js-packages/pull/383)

### Fixes

- Updated dependencies [[`d2b2835`](https://github.com/arnaud-zg/js-packages/commit/d2b2835b41f5ae6516c5a6980280a2326bef1415), [`ee78e3c`](https://github.com/arnaud-zg/js-packages/commit/ee78e3c59fd9e1905f583ab269f22db058a40441)]:
  - maturity-score@0.4.0
