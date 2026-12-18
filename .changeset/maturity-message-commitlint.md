---
"maturity-score": minor
---

The round's commit message is the game's to choose: `commitMessage` in `maturity-score.config.ts`
takes `conventionalCommit({ type, scope, headerMax })` or your own `(board) => string`. The default
is `chore(maturity): …`, with a scope, and its header stays within 100 characters: when the
level-ups do not fit, the header counts them and the body lists them, one a line.
