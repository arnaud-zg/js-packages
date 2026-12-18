# @maturity-score/git

## 0.4.0

### Features

- Breaking: git moves out of the core. `maturity-score` holds a `VersionControl` port (tags, remote, commit message), set by `versionControl` in `maturity-score.config.ts`; the new `@maturity-score/git` implements it with `git({ remote, commitMessage })`. `changelog` and the GitHub quests read tags and the remote through it, so a config using them adds `versionControl: git()`. `conventionalCommit({ type, scope, headerMax })` writes `chore(maturity): …` and keeps the header within 100 characters: when the level-ups do not fit, the header counts them and the body lists them. Without version control, `--message` and those quests throw and say how to set one. (https://github.com/arnaud-zg/js-packages/pull/383)

### Fixes

- Updated dependencies [[`d2b2835`](https://github.com/arnaud-zg/js-packages/commit/d2b2835b41f5ae6516c5a6980280a2326bef1415), [`ee78e3c`](https://github.com/arnaud-zg/js-packages/commit/ee78e3c59fd9e1905f583ab269f22db058a40441)]:
  - maturity-score@0.4.0
