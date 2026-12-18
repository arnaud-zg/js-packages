[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`:
[🚀 Tutorial](./tutorial.md) · **🛠️ How-to** · [📖 Reference](./reference.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to guides

- [Show the maturity in your README](#show-the-maturity-in-your-readme)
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

## Name the levels after your project

A name from your own world is easier to remember than a grade. Change `name` and `icon` in
`maturity-score.config.ts`, then play a round. Names are only labels, and nobody levels up or down.

| Project                   | Levels                                          |
| ------------------------- | ----------------------------------------------- |
| packages that get shipped | 📦 In the box → 🚚 On the road → 🏡 Own address |
| a code safety check       | 🔩 Raw steel → 🛡️ Shield up → 🏰 Blastproof     |
| a notebook                | ✏️ Scribble → 📓 Field notes → 📘 Print-ready   |

Keep them in an order anyone can guess, and say what to do at each level in `hint`. Rename a quest
with more care: `maturity-score/save` finds quests by name.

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
