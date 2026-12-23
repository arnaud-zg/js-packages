[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · [🛠️ How-to](./how-to.md) · **📖 Reference** ·
[💡 Explanation](./explanation.md)

# 📖 Reference

## Exports

| Subpath     | For                    | Holds                                                                                                                                           |
| ----------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `.`         | a config               | `defineGame`, `levelsFrom`, `workspacePackages`, `version`, `listed`, `worksFromReadme`, `saysWhereItRuns`, `badgeSvg`, `leaderboard`, `playIn` |
| `./plugin`  | a quest plugin         | `defineQuest`, `z`, the port types, `compareVersions`, `monthStart`, `monthsBefore`                                                             |
| `./decide`  | a tool that decides    | `decide`, `nodeContext`, `noVersionControl`, the types `Decided`, `DecisionLevels`, `Quest`, `QuestContext`                                     |
| `./save`    | a reader of the scores | `parseSave`, `subjectsMeeting`, the types `Save`, `SavedSubject`, `QuestResult`                                                                 |
| `./testing` | a plugin's test        | `sampleSubject`, `fakeContext`, `fakeVersionControl`, `questContract`                                                                           |

## `defineGame({ subjects, levels, outputs, versionControl })`

A full config, played by a test:
[`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts).

| Field            | Holds                                                                              |
| ---------------- | ---------------------------------------------------------------------------------- |
| `subjects`       | what is scored: `workspacePackages()` or any `({ cwd }) => Promise<Subject[]>`     |
| `levels`         | the first one `{ name, icon }`, then `{ name, icon, hint?, quests }`, lowest first |
| `outputs`        | where the board goes: `badgeSvg()`, `leaderboard()` or your own                    |
| `folder`         | where the round writes, from the repository root: `.maturity-score` by default     |
| `versionControl` | tags, remote and commit message: `git()`, see [Version control](#version-control)  |

A subject stands on the highest level whose quests, and every quest below, are all met. A `Subject`
is `{ id, names, version?, dirs? }`.

## `levelsFrom(data, quests)`

Gives the `levels` of `defineGame` from plain data, such as a JSON file several repositories share:
[how](./how-to.md#share-your-levels-between-repositories).

| Argument | Holds                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| `data`   | the levels, lowest first: `{ name, icon, hint? }`, then `{ name, icon, hint?, quests }`                        |
| `quests` | the quests the data can name, by their export name: `{ ...github, ...npm }`; maturity-score's own are built in |

In `data`, a quest is its name, `"worksFromReadme"`, or its name with options,
`{ "use": "version", "with": { "atLeast": "1.0.0" } }`. An unknown field, an unknown quest or a
wrong option throws when the config loads.

## Subjects and outputs

| Adapter                                   | Does                                                                                                                                     |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `workspacePackages({ families, ignore })` | every workspace package; a family of packages is one subject                                                                             |
| `badgeSvg({ colors, width })`             | writes `<id>.svg`: the icon, the level name, then its XP steps in a column, all filled at the top level; its tooltip adds the next quest |
| `leaderboard()`                           | writes `README.md`: every subject, its level, XP and next quest                                                                          |

`badgeSvg` takes two options, both optional:

| Option   | Default     | Does                                                                                                                                                 |
| -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colors` | `"classic"` | a palette's name, or your own `{ start, middle, top }`: the first level, the levels between, the top level; the ones left out keep `classic`'s       |
| `width`  | `"shared"`  | `"shared"`: every badge as wide as the widest level, so a column of badges lines up; `"own"`: each as wide as its own level, for a badge shown alone |

The palettes, all exported as `badgePalettes`:

| Name         | start / middle / top          | White text                   | Colour-blind readers                         |
| ------------ | ----------------------------- | ---------------------------- | -------------------------------------------- |
| `classic`    | `#e8590c` `#2f9e44` `#d4a017` | under WCAG AA (2.4 to 3.6:1) | orange and green look alike                  |
| `accessible` | `#b54708` `#0e7c7b` `#1d3a8a` | AA (5.0:1 or more)           | the most distinct levels, for every kind     |
| `blue-ramp`  | `#5b6b7f` `#1f6feb` `#0b2f6b` | AA (4.6:1 or more)           | the levels darken, so they read in greyscale |
| `okabe-ito`  | `#b34700` `#0b6e99` `#6a3d9a` | AA (5.5:1 or more)           | orange and blue apart; blue and purple close |

Pick one by name, `badgeSvg({ colors: "accessible" })`, or build on it:
`badgeSvg({ colors: { ...badgePalettes.accessible, top: "#000000" } })`.

## Quests

Each goes in a level's `quests`, under the name the badge shows: `"Grown up": version()`. An option
left out takes its default; `repo` is `GITHUB_REPOSITORY`, else the remote `versionControl` reads.

| Quest               | Import from                  | Options, with their defaults                                                                | Met when                                                                          |
| ------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `listed`            | `maturity-score`             | a list of names, `[]`                                                                       | the subject's id or a member is listed                                            |
| `version`           | `maturity-score`             | `atLeast: "1.0.0"`                                                                          | the lead's version is at least `atLeast`                                          |
| `worksFromReadme`   | `maturity-score`             | none                                                                                        | the lead package has an `examples/` folder, and a test in its `src/` names it     |
| `saysWhereItRuns`   | `maturity-score`             | none                                                                                        | the lead's `package.json` sets `engines.node` or `peerDependencies`               |
| `changelog`         | `@maturity-score/changesets` | `outFor: 3`, `months: 3`, `minReleases: 3`                                                  | out `outFor` months, `minReleases` releases in `months`, none breaking            |
| `npmDownloads`      | `@maturity-score/npm`        | `perMonth: 5000`, `months: 3`                                                               | `perMonth` downloads in each of the last `months` full months                     |
| `npmDailyDownloads` | `@maturity-score/npm`        | `perDay: 20`, `days: 30`                                                                    | a typical day (the middle one) of the last `days` has `perDay` downloads          |
| `githubIssues`      | `@maturity-score/github`     | `labels: ["bug", "priority: high"]`, `months: 3`, `packageLabel: "pkg: "`, `repo: <origin>` | no issue with `labels` open, none opened in `months`                              |
| `outsidePeople`     | `@maturity-score/github`     | `min: 5`, `maintainers: []`, `packageLabel: "pkg: "`, `repo: <origin>`                      | `min` issue or commit authors other than the owner, maintainers, bots             |
| `publicDependents`  | `@maturity-score/github`     | `min: 2`, `excludedOwners: [<owner>]`, `repo: <origin>`                                     | `min` public repos list it as a dependency, none owned by `excludedOwners`        |
| your own            | your file                    | its zod schema                                                                              | its `check` says so: see [Write your own quest](./how-to.md#write-your-own-quest) |

## The `maturity-score` command

| Command                    | Does                                                                                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maturity-score`           | plays a round from `maturity-score.config.ts`, prints the board, writes `.maturity-score/`                                                                                                        |
| `maturity-score --message` | the same, but prints only the commit message for the round                                                                                                                                        |
| `maturity-score setup`     | writes a starter config when there is none, plays a round, prints a table of badges for a README; on GitHub, offers to [refresh them by themselves](./how-to.md#refresh-the-badges-by-themselves) |
| `maturity-score pr`        | plays a round and opens a pull request of `.maturity-score/` alone, or updates the one still open; nothing when no quest was met or lost                                                          |

When only the date is new, nothing is written: the board and `save.json` keep the date an answer
last changed, and the command prints `nothing new since 2026-12-18`. `maturity-score pr` asks for
more, since a person reviews it: a quest met or lost, a new quest or a new subject. Numbers that
moved, or a check that failed, wait for the next one.

A quest that throws keeps its last answer from `.maturity-score/save.json`, marked ⚠️.

## Version control

`versionControl` in the config reads the repository: release tags for `changelog`, the remote for
the GitHub quests, and the message `--message` prints. `maturity-score pr` also pushes its round
with it. Left out, each of those throws and says to set one.

```ts
import { conventionalCommit, git } from "@maturity-score/git";

export default defineGame({
  // subjects, levels, outputs…
  versionControl: git({ commitMessage: conventionalCommit({ scope: "deps" }) }),
});
```

| `git()` option  | Default                | Does                                 |
| --------------- | ---------------------- | ------------------------------------ |
| `remote`        | `origin`               | the remote the GitHub quests read    |
| `commitMessage` | `conventionalCommit()` | writes the message, `(board) => str` |

| `conventionalCommit()` option | Default    | Does                                                                     |
| ----------------------------- | ---------- | ------------------------------------------------------------------------ |
| `type`                        | `chore`    | the Conventional Commits type                                            |
| `scope`                       | `maturity` | the scope; `""` leaves it out                                            |
| `headerMax`                   | `100`      | the longest header; past it, the header counts level-ups, the body lists |

| Level-ups         | Message                                                                     |
| ----------------- | --------------------------------------------------------------------------- |
| none              | `chore(maturity): refresh the maturity badges`                              |
| fit in the header | `chore(maturity): shiplane reached Hatchling 🐣`                            |
| too many          | `chore(maturity): 3 subjects levelled up`, then one `- …` line each in body |

Another version control implements `VersionControl` from `maturity-score/plugin`:
`{ tags(prefix), remoteUrl(), commitMessage(board), changes(), currentBranch(), pushBranch({ branch, message, paths, replace }) }`,
built from `{ cwd, run }`.

## Pull requests

`pullRequests` in the config is where `maturity-score pr` opens its pull request. Left out,
`maturity-score pr` throws and says to set one.

```ts
import { githubPullRequests } from "@maturity-score/github";

export default defineGame({
  // subjects, levels, outputs, versionControl…
  pullRequests: githubPullRequests(),
});
```

`githubPullRequests()` opens it with the `gh` command, through GitHub's REST API alone, and checks
that `gh` can read the repository before the round plays. `repo` (`owner/name`) names the
repository; without it, `gh` takes `GH_REPO`, else the remote. The pull request goes from
`chore/maturity-score-<date>-<time>` into the branch checked out. Its title is the round's commit
message header, and its body lists each subject's level and XP. While a round's pull request is
open, the next round replaces its commit with a forced push, so do not commit on that branch.

Another forge implements `PullRequests` from `maturity-score/plugin`:
`{ open({ base, head, title, body }) }`, answering the pull request's URL, built from
`{ cwd, run }`. It may add `ready()`, run before the round: it throws, saying how to fix it, when no
pull request could be opened. It may add `findOpen({ base, isRound })`, to update a round's pull
request still open, and `schedule(remoteUrl)`, what `maturity-score setup` offers to refresh the
badges by themselves.

## `maturity-score/decide`

Asks quests about one thing and gives the level it reached, so a tool decides from it: how far a
rollout goes, whether a version ships. It reads no config and writes nothing.

```ts
import { decide, nodeContext } from "maturity-score/decide";

const { reached, next } = await decide({
  levels: [{ name: "held" }, { name: "out", quests: { "Grown up": version() } }],
  about: { id: "my-lib", names: ["my-lib"], version: "1.2.0" },
  context: nodeContext(process.cwd()),
});
```

| Field of the answer | Holds                                                                   |
| ------------------- | ----------------------------------------------------------------------- |
| `level`, `reached`  | the level reached: its index in `levels`, and its name                  |
| `next`              | the first quest still to meet, `{ quest, evidence }`; absent at the top |
| `results`           | every quest's answer, under its name                                    |

A quest that throws is not met, and its evidence says why: a decision never rests on an older
answer, as a badge does. `about` is whatever your quests ask about: type the first parameter of
`check` to say what it holds.

## `maturity-score/save`

Reads `.maturity-score/save.json`, the last round. It plays nothing and fetches nothing: you hand it
the parsed JSON.

| Function                           | Gives                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `parseSave(json)`                  | the `Save`, or an error saying what is wrong and where; fields it does not know are dropped   |
| `subjectsMeeting(save, { anyOf })` | the ids of the subjects that meet at least one of these quests; a stale answer does not count |

A `Save` is `{ playedAt, subjects }`, and each subject `{ level, results }`: `level` is the index in
`levels`, `results` one `{ met, evidence, checkedAt, stale? }` per quest, under its name.
