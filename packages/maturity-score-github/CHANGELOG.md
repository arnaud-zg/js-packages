# @maturity-score/github

## 0.8.1

### Fixes

- The workflow `maturity-score setup` writes is named `Refresh maturity scores`, and a round with no level-up is titled `refresh the maturity scores`. (https://github.com/arnaud-zg/js-packages/pull/424)
- Updated dependencies []:
  - maturity-score@0.8.1

## 0.8.0

### Features

- `maturity-score pr` updates a round's pull request that is still open, instead of opening another. (https://github.com/arnaud-zg/js-packages/pull/419)

- `maturity-score setup` offers to refresh the badges by themselves on GitHub: daily, weekly or monthly. It writes a workflow that runs `maturity-score pr`; you merge its pull request, or choose to let the workflow do it. Run `setup` again to change how often. Elsewhere, it asks nothing. (https://github.com/arnaud-zg/js-packages/pull/419)

### Fixes

- Updated dependencies [[`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e), [`f39a744`](https://github.com/arnaud-zg/js-packages/commit/f39a744d649d812206b18393b25fac5997586b0e)]:
  - maturity-score@0.8.0

## 0.7.2

### Fixes

- `maturity-score pr` opens its pull request through GitHub's REST API, so it works where GraphQL is blocked or a proxy holds the token, such as a cloud agent session. It checks that `gh` can read the repository, not `gh auth status`. `githubPullRequests({ repo })` names the repository when the remote is not on github.com. (https://github.com/arnaud-zg/js-packages/pull/416)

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

### Features

- `publicDependents` takes `excludedOwners` in place of `owners`: the whole list of owners whose repos never count. The repository's owner is left out only when `excludedOwners` is not set. (https://github.com/arnaud-zg/js-packages/pull/400)

### Fixes

- Updated dependencies []:
  - maturity-score@0.6.0

## 0.5.0

### Features

- `maturity-score pr` plays a round and opens a pull request of `.maturity-score/` alone, apart from any release. Set `pullRequests: githubPullRequests()` from `@maturity-score/github` in the config; `git()` from `@maturity-score/git` pushes the round on its own branch. A version control that only reads still works: `changes`, `currentBranch` and `pushBranch` are optional. (https://github.com/arnaud-zg/js-packages/pull/390)

### Fixes

- The GitHub quests take their token from `gh auth token` when neither `GITHUB_TOKEN` nor `GH_TOKEN` is set, so `maturity-score` and `maturity-score pr` need no `GH_TOKEN=…` prefix with `gh` signed in. (https://github.com/arnaud-zg/js-packages/pull/392)

- `maturity-score pr` checks `gh auth status` before the round plays: with `gh` missing or signed out, it stops at once and says how to fix it, instead of after the round and its push. A `PullRequests` adapter may add `ready()` for such a check. (https://github.com/arnaud-zg/js-packages/pull/392)
- Updated dependencies [[`c653c11`](https://github.com/arnaud-zg/js-packages/commit/c653c112f1391d2084aeaa321aebb083d1a2375b), [`870e07a`](https://github.com/arnaud-zg/js-packages/commit/870e07af4e9e809fe4f1d91aab2febd736b5448b), [`f358a84`](https://github.com/arnaud-zg/js-packages/commit/f358a84ea3017b43eb3ead06d19bd8baa037ce94)]:
  - maturity-score@0.5.0

## 0.4.0

### Features

- Breaking: git moves out of the core. `maturity-score` holds a `VersionControl` port (tags, remote, commit message), set by `versionControl` in `maturity-score.config.ts`; the new `@maturity-score/git` implements it with `git({ remote, commitMessage })`. `changelog` and the GitHub quests read tags and the remote through it, so a config using them adds `versionControl: git()`. `conventionalCommit({ type, scope, headerMax })` writes `chore(maturity): …` and keeps the header within 100 characters: when the level-ups do not fit, the header counts them and the body lists them. Without version control, `--message` and those quests throw and say how to set one. (https://github.com/arnaud-zg/js-packages/pull/383)

- Two quests that show a package is used. `npmDailyDownloads` counts the downloads of a typical day, so a release-day spike from mirrors and crawlers counts once. `publicDependents` counts the public GitHub repos that list the package as a dependency, never your own. (https://github.com/arnaud-zg/js-packages/pull/382)

### Fixes

- Updated dependencies [[`d2b2835`](https://github.com/arnaud-zg/js-packages/commit/d2b2835b41f5ae6516c5a6980280a2326bef1415), [`ee78e3c`](https://github.com/arnaud-zg/js-packages/commit/ee78e3c59fd9e1905f583ab269f22db058a40441)]:
  - maturity-score@0.4.0

## 0.3.2

### Fixes

- Updated dependencies [[`b14c50d`](https://github.com/arnaud-zg/js-packages/commit/b14c50d7b305a957bb352af1c4f32e120208679d)]:
  - maturity-score@0.3.2

## 0.3.1

### Fixes

- Updated dependencies [[`98f0fe9`](https://github.com/arnaud-zg/js-packages/commit/98f0fe9469c19b8b135d67ddae478ff80ff5e20e)]:
  - maturity-score@0.3.1

## 0.3.0

### Fixes

- Updated dependencies [[`d8c82aa`](https://github.com/arnaud-zg/js-packages/commit/d8c82aacab30772379d88306813c01a29c90f755), [`6ff2fc3`](https://github.com/arnaud-zg/js-packages/commit/6ff2fc3cb93f3a03823fc1994d678dc270197ebd)]:
  - maturity-score@0.3.0

## 0.2.0

### Fixes

- Updated dependencies [[`bdd1f98`](https://github.com/arnaud-zg/js-packages/commit/bdd1f98e1e473910e5d71203c9d95f80a4ae777e)]:
  - maturity-score@0.2.0

## 0.1.1

### Fixes

- The README opens with the same badges and family table as every package, and ends with its documentation and changelog. (https://github.com/arnaud-zg/js-packages/pull/315)
- Updated dependencies [[`7b06609`](https://github.com/arnaud-zg/js-packages/commit/7b06609e79653732bd263e9a5c096ba2bd6309fd)]:
  - maturity-score@0.1.1

## 0.1.0

### Features

- On npm: `npm install --save-dev maturity-score` and the quest plugins you use. The family shares one version, like `shiplane` and its plugins. (https://github.com/arnaud-zg/js-packages/pull/280)

### Fixes

- Updated dependencies [[`b0431ee`](https://github.com/arnaud-zg/js-packages/commit/b0431ee60e1993f86f3fd1b0cba89ff3aad43c72), [`d33fa84`](https://github.com/arnaud-zg/js-packages/commit/d33fa84c547a97196f0976941762cef7aaefc09c), [`abf3eea`](https://github.com/arnaud-zg/js-packages/commit/abf3eea67295f0257100cb2bbf1b2796fd7d5d22), [`03a0a92`](https://github.com/arnaud-zg/js-packages/commit/03a0a92c2df8275d0e2cbb18a2651973657710f0)]:
  - maturity-score@0.1.0
