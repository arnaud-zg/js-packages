# maturity-score

## 0.8.1

No changes in this release.

## 0.8.0

### Features

- `maturity-score pr` updates a round's pull request that is still open, instead of opening another. (https://github.com/arnaud-zg/js-packages/pull/419)

- A new date alone no longer counts as a change: `maturity-score` writes nothing and says since when. `maturity-score pr` opens a pull request only when a quest is met or lost, or a quest or subject is new, not when a number moved or a check failed. (https://github.com/arnaud-zg/js-packages/pull/419)

- `maturity-score setup` offers to refresh the badges by themselves on GitHub: daily, weekly or monthly. It writes a workflow that runs `maturity-score pr`; you merge its pull request, or choose to let the workflow do it. Run `setup` again to change how often. Elsewhere, it asks nothing. (https://github.com/arnaud-zg/js-packages/pull/419)

## 0.7.2

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)

## 0.7.1

### Fixes

- Installs can pick up patches of the dependencies, `zod` included, without waiting for a release here. (https://github.com/arnaud-zg/js-packages/pull/408)

## 0.7.0

### Features

- Levels can live in a JSON file that several repositories share: `levelsFrom(data, { ...github })` turns it into the levels of `defineGame`. Two new quests, `worksFromReadme()` and `saysWhereItRuns()`, read the package itself. (https://github.com/arnaud-zg/js-packages/pull/404)

### Fixes

- The README links to how to refresh the badges again. (https://github.com/arnaud-zg/js-packages/pull/403)

## 0.6.0

No changes in this release.

## 0.5.0

### Features

- `maturity-score pr` plays a round and opens a pull request of `.maturity-score/` alone, apart from any release. Set `pullRequests: githubPullRequests()` from `@maturity-score/github` in the config; `git()` from `@maturity-score/git` pushes the round on its own branch. A version control that only reads still works: `changes`, `currentBranch` and `pushBranch` are optional. (https://github.com/arnaud-zg/js-packages/pull/390)

### Fixes

- Every badge has the same width, set by the widest level. The name sits on the left, and the XP steps sit in a column after the widest name, all filled at the top level. The steps are drawn boxes, so no font can stretch or crop them. The icon sits in its own box. `badgeSvg({ colors, width })` takes a palette by name, such as `"accessible"`, or your own colours; `width: "own"` sizes a badge shown alone. (https://github.com/arnaud-zg/js-packages/pull/389)

- `maturity-score pr` checks `gh auth status` before the round plays: with `gh` missing or signed out, it stops at once and says how to fix it, instead of after the round and its push. A `PullRequests` adapter may add `ready()` for such a check. (https://github.com/arnaud-zg/js-packages/pull/392)

## 0.4.0

### Features

- Breaking: git moves out of the core. `maturity-score` holds a `VersionControl` port (tags, remote, commit message), set by `versionControl` in `maturity-score.config.ts`; the new `@maturity-score/git` implements it with `git({ remote, commitMessage })`. `changelog` and the GitHub quests read tags and the remote through it, so a config using them adds `versionControl: git()`. `conventionalCommit({ type, scope, headerMax })` writes `chore(maturity): …` and keeps the header within 100 characters: when the level-ups do not fit, the header counts them and the body lists them. Without version control, `--message` and those quests throw and say how to set one. (https://github.com/arnaud-zg/js-packages/pull/383)

### Fixes

- A badge is as wide as its text: the full level name and every XP step show, and the text never runs past the edge. (https://github.com/arnaud-zg/js-packages/pull/385)

## 0.3.2

### Fixes

- The README opens on what you get and one real board of four packages, with why each one stands where it does. The tutorial needs only `maturity-score`, calls no network, and levels a package up. (https://github.com/arnaud-zg/js-packages/pull/377)

## 0.3.1

### Fixes

- The config `maturity-score setup` writes invites you to name the levels after your project. (https://github.com/arnaud-zg/js-packages/pull/370)

## 0.3.0

### Features

- `maturity-score/decide` asks quests about one thing and gives the level it reached, so a tool can decide from them: no config file, nothing written. A quest that cannot be checked counts as not met. (https://github.com/arnaud-zg/js-packages/pull/355)

- `maturity-score setup` gets you started in one command: it writes a starter config when there is none, plays a round, and prints a table of badges to paste in your README. (https://github.com/arnaud-zg/js-packages/pull/364)

## 0.2.0

### Features

- Another project can now read the scores: `maturity-score/save` gives `parseSave`, which checks a `save.json`, and `subjectsMeeting`, which names the subjects that meet any of the quests you ask for. (https://github.com/arnaud-zg/js-packages/pull/332)

## 0.1.1

### Fixes

- The README opens with the same badges and family table as every package, and ends with its documentation and changelog. (https://github.com/arnaud-zg/js-packages/pull/315)

## 0.1.0

### Features

- Breaking: everything is named after the package. The command is `maturity-score`, the config `maturity-score.config.ts`, and a round writes `.maturity-score/`. Rename `maturity.config.ts`, move `.maturity/` (or set `folder`), call `maturity-score` in your scripts, then update the badge URLs. (https://github.com/arnaud-zg/js-packages/pull/273)

- On npm: `npm install --save-dev maturity-score` and the quest plugins you use. The family shares one version, like `shiplane` and its plugins. (https://github.com/arnaud-zg/js-packages/pull/280)

### Fixes

- The README links its docs the same way as every other package, with one table of the four pages, and reads more easily. (https://github.com/arnaud-zg/js-packages/pull/307)

- The README and docs say how a quest is set up: a name in a level's `quests`, then a built-in quest, a plugin's or your own, with its options. The example config uses all three. (https://github.com/arnaud-zg/js-packages/pull/274)
