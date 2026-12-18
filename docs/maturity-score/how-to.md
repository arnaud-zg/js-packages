[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Show the maturity in your README](#show-the-maturity-in-your-readme)
- [Choose quests your users care about](#choose-quests-your-users-care-about)
- [Name the levels after your project](#name-the-levels-after-your-project)
- [Play a round after each release](#play-a-round-after-each-release)
- [Play a round locally](#play-a-round-locally)
- [Read the scores from another project](#read-the-scores-from-another-project)
- [Score a family as one subject](#score-a-family-as-one-subject)
- [Add a quest from a plugin](#add-a-quest-from-a-plugin)
- [Write your own quest](#write-your-own-quest)

## Show the maturity in your README

Recommended, not required: a reader sees how far to trust each package before installing it, and one
click says why.

1. Run `pnpm maturity-score setup`.
2. Paste the table it prints in your main README.
3. Commit the README, `maturity-score.config.ts` and `.maturity-score/`.

[A round on each release](#play-a-round-after-each-release) keeps the badges fresh. Added a package?
Run `setup` again for the new table: it never changes a config you have.

See it live: [the table](https://github.com/arnaud-zg/js-packages#readme) and
[the leaderboard](https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md) of
this repository.

| If                              | Then                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| npm shows that README too       | use full addresses, as in the [tutorial](./tutorial.md#4-show-a-badge): npm needs them for images |
| Prettier checks your repository | add `.maturity-score` to `.prettierignore`                                                        |
| release PRs get noisy           | add `.maturity-score/** linguist-generated=true` to `.gitattributes`: GitHub folds it             |

## Choose quests your users care about

A badge is read by someone deciding whether to install your package. Design the game from their
side: each level is a promise to them, and each quest is the proof of one promise.

1. **Write each level as a promise, in the user's words.** "Try it, the API may change" is a
   promise. "On the road" is not: nobody knows what it lets them do.
2. **List the questions a user asks before trusting that promise.** "Will the README example work?",
   "Will an upgrade break me?", "Does anyone else run it?"
3. **Answer each question with one yes or no that a script can read**: a file, a changelog, an API.
   When nothing can read it, list the subject by hand with `listed([...])`, and only if you stand
   behind it.
4. **Play a round on your real subjects, then cut what does not hold** (see the table below).
5. **Check the board reads as a promise**: each next quest is one thing you can do, or a date to
   wait for.

### An example: a library's three promises

| Level             | The promise to the user                           | The user's question              | Quest, met when                                                        |
| ----------------- | ------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------- |
| 🧪 Experimental   | Try it, but the API may change in any release     | —                                | —                                                                      |
| 🟢 Ready to adopt | Install it today, follow the README, and it works | Will the README example work?    | **Works from the README**: an `examples/` folder, run by a test        |
|                   |                                                   | Will it run on my setup?         | **Says where it runs**: `engines.node` or `peerDependencies` declared  |
|                   |                                                   | Will an upgrade break me?        | **No surprise breaks**: out 3 months, a release in them, none breaking |
|                   |                                                   | Is something known to be broken? | **No open serious bug**: no `bug` + `priority: high` issue open        |
| 🛡️ Battle-tested  | Other projects run it every day, it kept its 1.0  | Has it promised semver?          | **1.0 released**: version `1.0.0` or later                             |
|                   |                                                   | Did it keep that promise?        | **Kept its promise**: out 6 months, nothing breaking in them           |
|                   |                                                   | Is it used, or only downloaded?  | **Used every day**: 20 downloads or more on a typical day              |
|                   |                                                   | Does anyone else depend on it?   | **Used by other repos**: 2 public repos outside yours list it          |

```ts
import { changelog } from "@maturity-score/changesets";
import { githubIssues } from "@maturity-score/github";
import { badgeSvg, defineGame, leaderboard, version, workspacePackages } from "maturity-score";

import { saysWhereItRuns, usedByOtherRepos, usedEveryDay, worksFromReadme } from "./quests";

export default defineGame({
  subjects: workspacePackages(),
  levels: [
    { name: "Experimental", icon: "🧪" },
    {
      name: "Ready to adopt",
      icon: "🟢",
      hint: "then: release 1.0.0",
      quests: {
        "Works from the README": worksFromReadme(),
        "Says where it runs": saysWhereItRuns(),
        "No surprise breaks": changelog({ outFor: 3, months: 3, minReleases: 1 }),
        "No open serious bug": githubIssues({ months: 1 }),
      },
    },
    {
      name: "Battle-tested",
      icon: "🛡️",
      quests: {
        "1.0 released": version({ atLeast: "1.0.0" }),
        "Kept its promise": changelog({ outFor: 6, months: 6, minReleases: 1 }),
        "Used every day": usedEveryDay({ perDay: 20, days: 30 }),
        "Used by other repos": usedByOtherRepos({ min: 2, owners: ["your-login"] }),
      },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
```

The four quests from `./quests` are each one function: [write your own](#write-your-own-quest), or
start from
[this repository's](https://github.com/arnaud-zg/js-packages/tree/main/packages/maturity-quests/src).

### Measure what a user feels, not what is easy to count

Real numbers from this repository's packages, December 2026:

| Easy to count, but misleading                                                                                       | Measure instead                                                                                     |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **Downloads a month.** Each release brings about 300 from mirrors and crawlers: a package with 4 a day showed 1,874 | **Downloads on a typical day**: the middle of the last 30 days, so a spike moves it one day at most |
| **Releases a month.** A settled package that ships rarely fails, a busy one passes                                  | **No breaking change** in 3 months, with at least one release to show it is kept up                 |
| **Outside people opening issues.** All 11 issues ever opened were the maintainer's: it would never be met           | **Public repos that list it as a dependency**, outside your own accounts and organizations          |
| **No bug reported.** True of every package nobody uses                                                              | Keep it as a guard only, next to quests that prove use                                              |
| **A list you fill in by hand** for something a script can read                                                      | A file check: `examples/` run by a test, `engines` in `package.json`                                |

### Cut a quest when

| Sign on the board                                      | Why it fails the user                                 |
| ------------------------------------------------------ | ----------------------------------------------------- |
| No subject meets it, and none is getting closer        | The level above it is a wall: the badge stops meaning |
| Every subject meets it, whatever its state             | It tells the user nothing                             |
| More releases, more noise or more clicks would meet it | It rewards the wrong work                             |
| Its next step is "get strangers to do something"       | Nobody can act on it                                  |

## Name the levels after your project

A name from your own world is easier to remember than a grade. Change `name` and `icon` in
`maturity-score.config.ts`, then play a round. Names are only labels, and nobody levels up or down.

| Project                 | Levels                                                 |
| ----------------------- | ------------------------------------------------------ |
| packages people install | 🧪 Experimental → 🟢 Ready to adopt → 🛡️ Battle-tested |
| a code safety check     | 🔩 Raw steel → 🛡️ Shield up → 🏰 Blastproof            |
| a notebook              | ✏️ Scribble → 📓 Field notes → 📘 Print-ready          |

Keep them in an order anyone can guess, name each after what it promises the user, and say what to
do at each level in `hint`. Rename a quest with more care: `maturity-score/save` finds quests by
name.

## Play a round after each release

Play it in the command that versions the release, so the release PR commits `.maturity-score/` with
the versions. Only a release PR runs that command: a test version never does, and nothing pushes to
the default branch. With shiplane and Changesets, in `package.json`:

```json
"scripts": { "changeset:version": "pnpm maturity-score && changeset version" }
```

and in `shiplane.config.ts`:

```ts
versioning: changesetsVersioning({ version: ["pnpm", "-s", "changeset:version"] }),
```

shiplane gives the command a GitHub token, which the GitHub quests read. Without shiplane, run
`pnpm maturity-score` wherever your release tool bumps versions.

## Play a round locally

```sh
GH_TOKEN=$(gh auth token) pnpm maturity-score   # the token lifts GitHub's limit of 60 requests an hour
```

## Read the scores from another project

1. Commit `.maturity-score/`, so `save.json` has an address.
2. In the other project, add `maturity-score` and read the file:

```ts
import { parseSave, subjectsMeeting } from "maturity-score/save";

const url = "https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity-score/save.json";
const save = parseSave(await (await fetch(url)).json());

subjectsMeeting(save, { anyOf: ["Calm API", "Popular"] }); // ["my-lib"]
```

Name the quests as the config does: an unknown name meets nothing. An answer kept from an earlier
round does not count. Both functions: [reference](./reference.md#maturity-scoresave).

## Score a family as one subject

A package and its plugins share one version, so they share one level. Name the family; its first
name is the lead, whose version and folder speak for it:

```ts
workspacePackages({
  families: { shiplane: ["shiplane", "@shiplane/*"] },
  ignore: ["@shiplane/integration"],
});
```

## Add a quest from a plugin

1. Add the plugin as a dependency beside `maturity-score`, such as `@maturity-score/npm`.
2. Import its quest in `maturity-score.config.ts`, and give it a name in a level's `quests`:

```ts
import { npmDownloads } from "@maturity-score/npm";

// in levels:
{
  name: "Ready to fly",
  icon: "🦅",
  quests: {
    Popular: npmDownloads({ perMonth: 1000 }), // months left out: 3, its default
  },
},
```

Every quest and its options: [reference](./reference.md#quests). A full config using one:
[`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts).

## Write your own quest

1. Write it in its own file, importing only `maturity-score/plugin`. Its options are a zod schema,
   checked when the config loads; `check` says whether a subject meets it, and why:

```ts
// on-call.quest.ts
import { defineQuest, z } from "maturity-score/plugin";

export const onCall = defineQuest({
  options: z.object({ team: z.string() }),
  check: async (subject, { team }, { fetch }) =>
    (await fetch(`https://pager.example/${team}/${subject.id}`)).ok
      ? { met: true, evidence: `${team} on call` }
      : { met: false, evidence: `no rota for ${team}` },
});
```

2. Import it in `maturity-score.config.ts` and use it like any other quest:

```ts
import { onCall } from "./on-call.quest";

// in a level's quests:
"On call": onCall({ team: "core" }),
```

3. Test it with `questContract` from `maturity-score/testing`, which hands it a fake `fetch`, clock
   and shell:

```ts
import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";

questContract("onCall", () => onCall({ team: "core" }), {
  subject: sampleSubject(),
  context: fakeContext({ fetch: { "https://pager.example/core/": {} } }),
});
```

- **`check` reads, never writes.** It gets `now`, `cwd`, `env`, `fetch` and `run` from the core.
- **Throw when you cannot tell**: the core keeps the last answer.
- **Evidence is one line a person acts on**: "1 more release (2 in 3 months)", not "false".

Both files, played by a test:
[`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts)
and [`examples/on-call.quest.ts`](../../packages/maturity-score/examples/on-call.quest.ts).
