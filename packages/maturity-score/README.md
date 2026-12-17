# 🏆 maturity-score

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-changesets/README.md"><code>@maturity-score/changesets</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/changesets"><img src="https://img.shields.io/npm/v/@maturity-score/changesets.svg?label=npm" alt="@maturity-score/changesets npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/changesets"><img src="https://img.shields.io/npm/dm/@maturity-score/changesets.svg?label=downloads" alt="@maturity-score/changesets npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-github/README.md"><code>@maturity-score/github</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/github"><img src="https://img.shields.io/npm/v/@maturity-score/github.svg?label=npm" alt="@maturity-score/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/github"><img src="https://img.shields.io/npm/dm/@maturity-score/github.svg?label=downloads" alt="@maturity-score/github npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-npm/README.md"><code>@maturity-score/npm</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/npm"><img src="https://img.shields.io/npm/v/@maturity-score/npm.svg?label=npm" alt="@maturity-score/npm npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/npm"><img src="https://img.shields.io/npm/dm/@maturity-score/npm.svg?label=downloads" alt="@maturity-score/npm npm downloads"></a></td></tr>
</table>

</div>

**The maturity game: each package, family or service climbs levels by meeting quests, and a badge
shows its level and its next quest.** You choose the levels and the quests; a quest is a plugin, so
the core knows no npm and no GitHub.

```
🥚 Egg  ▰▰▱ 2/3 · next: Calm API
```

```mermaid
flowchart LR
  S["subjects<br/>workspacePackages()"] --> P["play"]
  Q["quests<br/>one plugin each"] --> P
  P --> B["badges<br/>&lt;id&gt;.svg"]
  P --> L["leaderboard<br/>README.md"]
  P --> V["save.json<br/>last answers"]
```

```sh
npm install --save-dev maturity-score @maturity-score/changesets @maturity-score/npm @maturity-score/github
```

This repository
[plays it on its own packages](https://github.com/arnaud-zg/js-packages/blob/main/maturity-score.config.ts)
on every release.

## Set it up

1. **Write `maturity-score.config.ts`** at the repository root. Start from the
   [complete example](./examples/maturity-score.config.ts), which a test plays: it uses a built-in
   quest, a plugin's quest and a quest of its own.
2. **Run `pnpm maturity-score`.** It prints the board and writes `.maturity-score/`.
3. **Show a badge** from `.maturity-score/<id>.svg` (see [Run it](#run-it)).

## How a quest is set up

A level lists its quests. Each one is a name, the one the badge shows, and a quest called with its
options:

```ts
levels: [
  { name: "Egg", icon: "🥚" }, // the first level: no quests, every package starts here
  {
    name: "Hatchling",
    icon: "🐣",
    quests: {
      "Well explained": listed(["my-lib"]), // built in: from "maturity-score"
      "Calm API": changelog({ minReleases: 1 }), // a plugin: from "@maturity-score/changesets"
      "On call": onCall({ team: "core" }), // your own: from ./on-call.quest.ts
    },
  },
],
```

| Rule                | What it means                                                      |
| ------------------- | ------------------------------------------------------------------ |
| A level is reached  | when its quests, and every quest of the levels below, are met      |
| XP `▰▱▱ 1/3`        | the quests met toward the next level                               |
| The next quest      | the first one not met; the badge shows its name, the board its why |
| A quest that throws | keeps its last answer from `save.json`, flagged ⚠️                 |
| Options left out    | take their defaults; wrong ones fail when the config loads         |

Every quest, its options and their defaults:
[reference](../../docs/maturity-score/reference.md#quests).

```sh
maturity-score            # plays a round: prints the board, writes .maturity-score/
maturity-score --message  # the same, but prints only a commit message: "chore: maturity (my-lib reached Hatchling 🐣)"
```

## Run it

```sh
pnpm build
GH_TOKEN=$(gh auth token) pnpm maturity-score   # the token lifts GitHub's limit of 60 requests an hour
```

It prints the board and writes `.maturity-score/`: one `<id>.svg` badge per subject, `README.md`
(the leaderboard) and `save.json`. Commit the folder, and show a badge from it:

```md
[![maturity](https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity-score/<id>.svg)](https://github.com/<owner>/<repo>/blob/main/.maturity-score/README.md)
```

Recommended: one Maturity column in the table of your main README, and the round on each release.
[How to, with an example](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md#show-the-maturity-in-your-readme).

### Read the scores elsewhere

Another project, such as a website, reads `save.json` with `maturity-score/save`. It plays nothing:

```ts
import { parseSave, subjectsMeeting } from "maturity-score/save";

const url = "https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity-score/save.json";
const save = parseSave(await (await fetch(url)).json());
subjectsMeeting(save, { anyOf: ["Calm API", "Popular"] }); // ["my-lib"]
```

### On each release

Play the round in the command that versions the release, so the release PR carries it. With shiplane
and Changesets:

```json
"scripts": { "changeset:version": "pnpm maturity-score && changeset version" }
```

```ts
versioning: changesetsVersioning({ version: ["pnpm", "-s", "changeset:version"] }),
```

Only a release PR runs it: a test version never does, and nothing pushes to the default branch.

## What plugs in

| Port       | Answers                        | Built in                                  | Plugins                                         |
| ---------- | ------------------------------ | ----------------------------------------- | ----------------------------------------------- |
| `subjects` | what is scored                 | `workspacePackages({ families, ignore })` | any `() => Promise<Subject[]>`                  |
| quests     | one question about one subject | `version({ atLeast })`, `listed([names])` | `@maturity-score/changesets`, `/npm`, `/github` |
| `outputs`  | where the board is shown       | `badgeSvg()`, `leaderboard()`             | any `(board, { write }) => Promise<void>`       |

A `Subject` is `{ id, names, version?, dirs? }`: a family's first name is its lead. Nothing needs a
folder, so a list of services is a subject source too.

## Write a quest

A plugin imports only `maturity-score/plugin`, and checks itself with `maturity-score/testing`:

```ts
import { defineQuest, z } from "maturity-score/plugin";

export const onCall = defineQuest({
  options: z.object({ team: z.string().describe("Who answers the pager") }),
  check: async (subject, { team }, { fetch }) => {
    const ok = (await fetch(`https://pager.example/${team}/${subject.id}`)).ok;
    return ok
      ? { met: true, evidence: `${team} on call` }
      : { met: false, evidence: `no rota for ${team}` };
  },
});
```

```ts
import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";

questContract("onCall", () => onCall({ team: "core" }), {
  subject: sampleSubject(),
  context: fakeContext({ fetch: { "https://pager.example/core/": {} } }),
});
```

- **`check` reads, never writes.** It gets `now`, `cwd`, `env`, `fetch` and `run` from the core, so
  a test hands it fakes.
- **Throw when you cannot tell**: the core keeps the last answer.
- **Evidence is one line a person acts on**: "1 more release (2 in 3 months)", not "false".
- Wrong options fail when the config loads, with what to fix.

## 📚 Documentation

| If you want to…                  | Read                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch     | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)       |
| get a specific task done         | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)    |
| look up a command, field or rule | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md)     |
| understand why it works this way | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md) |
| see what changed in each release | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/CHANGELOG.md) |
