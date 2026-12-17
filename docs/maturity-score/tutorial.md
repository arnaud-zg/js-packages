[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`: **🚀 Tutorial** ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · [💡 Explanation](./explanation.md)

# 🚀 Tutorial

**In 3 steps your packages get a level, a badge and their next quest.** You need a pnpm, npm or yarn
workspace and Node 22.18 or later, which loads a `.ts` config as it is.

```mermaid
flowchart LR
  C["1. maturity-score.config.ts"] --> R["2. maturity-score"] --> B["3. a badge in the README"]
```

## 1. Write the config

Install it, and the plugins you use, at the repository root:

```sh
npm install --save-dev maturity-score @maturity-score/changesets @maturity-score/npm @maturity-score/github
```

In a hurry? `pnpm maturity-score setup` writes a smaller config, plays it and prints the badges to
paste. To learn how it works, copy the two example files, which a test plays, to the repository
root:

- [`examples/maturity-score.config.ts`](../../packages/maturity-score/examples/maturity-score.config.ts):
  the game.
- [`examples/on-call.quest.ts`](../../packages/maturity-score/examples/on-call.quest.ts): a quest of
  your own.

```ts
// maturity-score.config.ts, at the repository root: `pnpm maturity-score` plays it.
import { changelog } from "@maturity-score/changesets";
import { npmDownloads } from "@maturity-score/npm";
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

import { onCall } from "./on-call.quest";

export default defineGame({
  // What is scored: every package of the workspace.
  subjects: workspacePackages(),
  // Lowest first. A package stands on the highest level whose quests, and every quest below, are met.
  levels: [
    // The first level has no quests: every package starts there.
    { name: "Egg", icon: "🥚" },
    {
      name: "Hatchling",
      icon: "🐣",
      hint: "release 1.0.0", // shown after the level, on the leaderboard
      // Each quest: the name the badge shows, then the quest and its options.
      quests: {
        // Built in: met for the packages you name.
        "Well explained": listed(["my-lib"]),
        // From a plugin: 1 release or more in the last 3 months, none breaking.
        "Calm API": changelog({ outFor: 0, months: 3, minReleases: 1 }),
      },
    },
    {
      name: "Ready to fly",
      icon: "🦅",
      quests: {
        "Grown up": version({ atLeast: "1.0.0" }),
        Popular: npmDownloads({ perMonth: 1000, months: 3 }),
        // Your own, from ./on-call.quest.ts.
        "On call": onCall({ team: "core" }),
      },
    },
  ],
  // Where the board goes: one badge per package, and the leaderboard.
  outputs: [badgeSvg(), leaderboard()],
});
```

Each level's `quests` maps the name the badge shows to a quest and its options. The three kinds are
used the same way:

| Kind     | In the example | Comes from                                        |
| -------- | -------------- | ------------------------------------------------- |
| built in | `listed`       | `maturity-score`                                  |
| a plugin | `changelog`    | `@maturity-score/changesets`, installed beside it |
| your own | `onCall`       | `./on-call.quest.ts`:                             |

```ts
// A quest of your own: met when the team has an on-call rota for the subject.
import { defineQuest, z } from "maturity-score/plugin";

export const onCall = defineQuest({
  options: z.object({ team: z.string().describe("Who answers the pager") }),
  check: async (subject, { team }, { fetch }) =>
    (await fetch(`https://pager.example/${team}/${subject.id}`)).ok
      ? { met: true, evidence: `${team} on call` }
      : { met: false, evidence: `no rota for ${team}` },
});
```

## 2. Play a round

```sh
pnpm maturity-score
```

You should see the board: each package's level, its XP toward the next level, its next quest and
what that quest says.

```
🏆 Maturity, 2026-12-08
🥚 Egg → 🐣 Hatchling (release 1.0.0) → 🦅 Ready to fly

my-lib     🐣 Hatchling  ▰▱▱ 1/3 · next: Grown up
           └ release 1.0.0 (on 0.2.0)
other-lib  🥚 Egg  ▱▱ 0/2 · next: Well explained
           └ your call: list it in maturity-score.config.ts
```

The round also writes `.maturity-score/`: one `<id>.svg` badge per package, `README.md` (the
leaderboard) and `save.json`.

## 3. Show a badge

Commit `.maturity-score/`, then show a badge in a README, linked to the leaderboard:

```md
[![maturity](https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity-score/my-lib.svg)](https://github.com/<owner>/<repo>/blob/main/.maturity-score/README.md)
```

Next, both recommended:
[show every package's level in a table](./how-to.md#show-the-maturity-in-your-readme), and
[refresh it on every release](./how-to.md#play-a-round-after-each-release).
