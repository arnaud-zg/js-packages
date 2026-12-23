[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Show the maturity in your README](#show-the-maturity-in-your-readme)
- [Choose quests your users care about](#choose-quests-your-users-care-about)
- [Name the levels after your project](#name-the-levels-after-your-project)
- [Refresh the badges with a pull request](#refresh-the-badges-with-a-pull-request)
- [Refresh the badges by themselves](#refresh-the-badges-by-themselves)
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

[A round as a pull request](#refresh-the-badges-with-a-pull-request) keeps the badges fresh. Added a
package? Run `setup` again for the new table: it never changes a config you have.

See it live: [the table](https://github.com/arnaud-zg/js-packages#readme) and
[the leaderboard](https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md) of
this repository.

| If                              | Then                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| npm shows that README too       | use full addresses, as in the [tutorial](./tutorial.md#4-show-a-badge): npm needs them for images |
| Prettier checks your repository | add `.maturity-score` to `.prettierignore`                                                        |
| round PRs get noisy             | add `.maturity-score/** linguist-generated=true` to `.gitattributes`: GitHub folds it             |

## Choose quests your users care about

A badge is read by someone deciding whether to rely on what you score. Design the game from their
side: each level is a promise to them, and each quest proves one part of it. maturity-score decides
nothing about which promises or which proofs: they are your config, so each project writes its own.

1. **Write each level as a promise, in the user's words.** "Try it, the API may change" is a
   promise. "On the road" is not: nobody knows what it lets them do.
2. **List the questions a user asks before trusting that promise.** "Will an upgrade break me?", "Is
   something known to be broken?", "Does anyone else run it?"
3. **Answer each question with one yes or no.** Take a quest from a plugin when one fits. Otherwise
   [write your own](#write-your-own-quest), reading a file, a changelog or an API. When no script
   can tell, list the subject by hand with `listed([...])`, and only if you stand behind it.
4. **Play a round on your real subjects, then cut what does not hold** (see the tables below).
5. **Check the board reads as a promise**: each next quest is one thing to do, or a date to wait
   for.

### An example: a library's three promises

| Level             | The promise to the user                           | The user's question              | Quest                                           |
| ----------------- | ------------------------------------------------- | -------------------------------- | ----------------------------------------------- |
| 🧪 Experimental   | Try it, but the API may change in any release     | —                                | —                                               |
| 🟢 Ready to adopt | Install it today, follow the README, and it works | Will an upgrade break me?        | `changelog()`: out a while, none breaking       |
|                   |                                                   | Is something known to be broken? | `githubIssues()`: no serious bug open           |
|                   |                                                   | Will the README example work?    | `worksFromReadme()`: a test runs the example    |
| 🛡️ Battle-tested  | Safe to rely on for years                         | Has it promised semver?          | `version()`: `1.0.0` or later                   |
|                   |                                                   | Did it keep that promise?        | `changelog()` over a longer window              |
|                   |                                                   | Does anyone else run it?         | `publicDependents()`: public repos depend on it |

```ts
import { changelog } from "@maturity-score/changesets";
import { githubIssues, publicDependents } from "@maturity-score/github";
import {
  badgeSvg,
  defineGame,
  leaderboard,
  version,
  worksFromReadme,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  subjects: workspacePackages(),
  levels: [
    { name: "Experimental", icon: "🧪" },
    {
      name: "Ready to adopt",
      icon: "🟢",
      hint: "then: release 1.0.0",
      quests: {
        "No surprise breaks": changelog({ outFor: 3, months: 3, minReleases: 1 }),
        "No open serious bug": githubIssues({ months: 1 }),
        "Works from the README": worksFromReadme(),
      },
    },
    {
      name: "Battle-tested",
      icon: "🛡️",
      quests: {
        "1.0 released": version({ atLeast: "1.0.0" }),
        "Kept its promise": changelog({ outFor: 6, months: 6, minReleases: 1 }),
        "Used by other repos": publicDependents({ min: 2 }),
      },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
```

Another project asks other questions, so it plays other quests:

| Project             | A promise                  | A question, and the quest that answers it                              |
| ------------------- | -------------------------- | ---------------------------------------------------------------------- |
| an internal service | "Other teams can call it"  | "Is someone paged when it breaks?": your own quest, read from the rota |
| a design system     | "Safe to use in a product" | "Does it pass accessibility checks?": your own quest, read from CI     |
| a set of docs       | "Up to date with the code" | "Was it reviewed since the last release?": `listed([...])`             |

[How this repository plays it](../contributing/reference.md#the-maturity-game): its promises, its
quests, and the numbers that made it drop some.

### Measure what a user feels, not what is easy to count

| Easy to count, but often misleading                                                              | Ask instead                                                                 |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **A total that follows your own activity**, such as downloads a month: releases and bots move it | A measure a spike cannot move, such as a typical day: `npmDailyDownloads()` |
| **How often you ship.** A settled subject that ships rarely fails, a busy one passes             | Whether a change broke users, with one sign that the subject is kept up     |
| **What strangers must do**, such as outside people opening issues                                | Where users already leave a trace you can read: `publicDependents()`        |
| **An absence**, such as no bug reported. True of anything nobody uses                            | Keep it as a guard only, next to quests that prove use                      |
| **A list kept by hand** for something a script can read                                          | The file, the changelog or the API that answers it                          |

### Cut a quest when

| Sign on the board                                      | Why it fails the user                                 |
| ------------------------------------------------------ | ----------------------------------------------------- |
| No subject meets it, and none is getting closer        | The level above it is a wall: the badge stops meaning |
| Every subject meets it, whatever its state             | It tells the user nothing                             |
| More releases, more noise or more clicks would meet it | It rewards the wrong work                             |
| Its next step is "get strangers to do something"       | Nobody can act on it                                  |

## Share your levels between repositories

Keep the levels and their thresholds in one JSON file, in a package each repository installs:

```json
[
  { "name": "Experimental", "icon": "🧪" },
  {
    "name": "Ready to adopt",
    "icon": "🟢",
    "quests": {
      "Works from the README": "worksFromReadme",
      "No open serious bug": { "use": "githubIssues", "with": { "months": 1 } }
    }
  }
]
```

Each repository builds its game from it, and hands over the quest packages the file names:

```ts
import * as github from "@maturity-score/github";
import { badgeSvg, defineGame, leaderboard, levelsFrom, workspacePackages } from "maturity-score";
import levels from "my-configs/levels.json" with { type: "json" };

export default defineGame({
  subjects: workspacePackages(),
  levels: levelsFrom(levels, { ...github }),
  outputs: [badgeSvg(), leaderboard()],
});
```

A misspelled quest or a wrong option fails when the config loads. What the data can hold:
[reference](./reference.md#levelsfromdata-quests).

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

## Refresh the badges with a pull request

Recommended: a round goes in its own pull request, apart from any release. A reviewer sees the board
alone, and a release never waits on a round.

1. Add the adapters: `pnpm add -D @maturity-score/git @maturity-score/github`.
2. Name them in `maturity-score.config.ts`:

   ```ts
   import { git } from "@maturity-score/git";
   import { githubPullRequests } from "@maturity-score/github";

   export default defineGame({
     // subjects, levels, outputs…
     versionControl: git(),
     pullRequests: githubPullRequests(),
   });
   ```

3. Add the script to `package.json`:

   ```json
   "scripts": { "maturity-score:pr": "maturity-score pr" }
   ```

4. Run `pnpm maturity-score:pr` on your default branch, up to date, with nothing uncommitted.

It plays a round, commits `.maturity-score/` alone on its own branch, pushes it, and opens a pull
request against the branch you were on. Then it switches back. When no quest was met or lost, it
opens nothing: a download count that moved is not worth a review. When an earlier round's pull
request is still open, it updates that one.

| If                                                | Then                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| it says your working tree has changes             | `git stash --include-untracked`, run it again, then `git stash pop`     |
| `gh` is not signed in                             | `gh auth login`                                                         |
| your remote is not on github.com, such as a proxy | `githubPullRequests({ repo: "owner/name" })`                            |
| your config imports packages built in this repo   | build them first: `"pnpm build && maturity-score pr"`                   |
| you use another forge than GitHub                 | write a `pullRequests` adapter: `{ open({ base, head, title, body }) }` |

## Refresh the badges by themselves

On GitHub, a scheduled workflow plays the round and opens its pull request, so nobody has to
remember it. You merge it, or let the workflow do it.

1. Set up [the pull request](#refresh-the-badges-with-a-pull-request) first: steps 1 and 2.
2. Run `pnpm maturity-score setup`. Press Enter twice for weekly, merged by you:

   ```text
   Refresh the badges automatically?  [weekly] / daily / monthly / no
   Merge each pull request without a review?  [no] / yes
   ```

3. Open the link it prints, and tick **Allow GitHub Actions to create and approve pull requests**.
4. Commit `.github/workflows/maturity-score.yml` to your default branch.

Weekly suits most projects: quests count in months, so few are met or lost in a day. A pull request
left open is updated by the next round, so they never pile up.

| To                              | Do                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| change how often, or who merges | run `pnpm maturity-score setup` again: only the `cron` and `AUTO_MERGE` lines change |
| refresh now                     | **Actions** → **Refresh maturity scores** → **Run workflow**                         |
| stop it                         | delete the workflow file                                                             |

| If                                                               | Then                                                                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `setup` does not ask                                             | it needs a github.com remote (or `repo`), `githubPullRequests()` in the config and a terminal |
| you chose yes, and your branch rules ask for a review or a check | **Publish the new badges** fails and the pull request stays open: merge it yourself           |
| you chose yes, and your repository forbids squash merges         | change `--squash` to `--merge` or `--rebase` in the workflow                                  |
| your config imports packages built in this repo                  | give the install step an `install-command` that builds them                                   |
| it stopped after 60 days without activity                        | GitHub disables schedules in quiet public repositories: enable it again in **Actions**        |

Standard GitHub runners are
[free in public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions);
a private one spends its included minutes.

## Play a round locally

```sh
pnpm maturity-score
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
