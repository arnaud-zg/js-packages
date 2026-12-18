# 🧪 @arnaud-zg/maturity-quests

Private, never published. The four quests this repository's
[maturity game](https://github.com/arnaud-zg/js-packages/blob/main/docs/contributing/reference.md#the-maturity-game)
adds to
[maturity-score](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md),
each answering one question a user asks before installing a package.

| Quest              | The user's question             | File                               |
| ------------------ | ------------------------------- | ---------------------------------- |
| `worksFromReadme`  | Will the README example work?   | `src/works-from-readme.quest.ts`   |
| `saysWhereItRuns`  | Will it run on my setup?        | `src/says-where-it-runs.quest.ts`  |
| `usedEveryDay`     | Is it used, or only downloaded? | `src/used-every-day.quest.ts`      |
| `usedByOtherRepos` | Does anyone else depend on it?  | `src/used-by-other-repos.quest.ts` |

```sh
pnpm --filter @arnaud-zg/maturity-quests test
```
