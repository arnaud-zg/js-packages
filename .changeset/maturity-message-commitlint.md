---
"maturity-score": minor
"@maturity-score/git": minor
"@maturity-score/changesets": minor
"@maturity-score/github": minor
---

Breaking: git moves out of the core. `maturity-score` holds a `VersionControl` port (tags, remote,
commit message), set by `versionControl` in `maturity-score.config.ts`; the new
`@maturity-score/git` implements it with `git({ remote, commitMessage })`. `changelog` and the
GitHub quests read tags and the remote through it, so a config using them adds
`versionControl: git()`. `conventionalCommit({ type, scope, headerMax })` writes
`chore(maturity): …` and keeps the header within 100 characters: when the level-ups do not fit, the
header counts them and the body lists them. Without version control, `--message` and those quests
throw and say how to set one.
