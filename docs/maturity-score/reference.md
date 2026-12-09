[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · **📖 Reference** ·
[💡 Explanation](./explanation.md)

# 📖 Reference: `maturity-score`

## Exports

| Subpath     | For             | Holds                                                                                       |
| ----------- | --------------- | ------------------------------------------------------------------------------------------- |
| `.`         | a config        | `defineGame`, `workspacePackages`, `version`, `listed`, `badgeSvg`, `leaderboard`, `playIn` |
| `./plugin`  | a quest plugin  | `defineQuest`, `z`, the port types, `compareVersions`, `monthStart`, `monthsBefore`         |
| `./testing` | a plugin's test | `sampleSubject`, `fakeContext`, `questContract`                                             |

## `defineGame({ subjects, levels, outputs })`

A full config, played by a test:
[`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts).

| Field      | Holds                                                                              |
| ---------- | ---------------------------------------------------------------------------------- |
| `subjects` | what is scored: `workspacePackages()` or any `({ cwd }) => Promise<Subject[]>`     |
| `levels`   | the first one `{ name, icon }`, then `{ name, icon, hint?, quests }`, lowest first |
| `outputs`  | where the board goes: `badgeSvg()`, `leaderboard()` or your own                    |
| `folder`   | where the round writes, from the repository root: `.maturity-score` by default     |

A subject stands on the highest level whose quests, and every quest below, are all met. A `Subject`
is `{ id, names, version?, dirs? }`.

## Built-in adapters

| Adapter                                   | Does                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------- |
| `workspacePackages({ families, ignore })` | every workspace package; a family of packages is one subject           |
| `version({ atLeast })`                    | met when the lead's `package.json` version is at least `atLeast`       |
| `listed(names)`                           | met when the subject's id or a member is in `names`                    |
| `badgeSvg()`                              | writes `<id>.svg`, at most 150px wide; its tooltip holds the full text |
| `leaderboard()`                           | writes `README.md`: every subject, its level, XP and next quest        |

## Quest plugins

| Package                      | Quest                                             | Options                                      |
| ---------------------------- | ------------------------------------------------- | -------------------------------------------- |
| `@maturity-score/changesets` | `changelog`: out for a while, releasing, calm     | `outFor` 3, `months` 3, `minReleases` 3      |
| `@maturity-score/npm`        | `npmDownloads`: downloads each month, in a row    | `perMonth` 5000, `months` 3                  |
| `@maturity-score/github`     | `githubIssues`: no serious bug open or new        | `labels`, `months`, `packageLabel`, `repo`   |
| `@maturity-score/github`     | `outsidePeople`: people other than the maintainer | `min`, `maintainers`, `packageLabel`, `repo` |

## The `maturity` command

| Command                    | Does                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `maturity-score`           | plays a round from `maturity-score.config.ts`, prints the board, writes `.maturity-score/` |
| `maturity-score --message` | the same, but prints only the commit message for the round                                 |

A quest that throws keeps its last answer from `.maturity-score/save.json`, marked ⚠️.
