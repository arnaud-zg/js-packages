[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`: **🚀 Tutorial** ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · [💡 Explanation](./explanation.md)

# 🚀 Tutorial

**In 4 steps your packages get a level, a badge and their next quest, and you watch one of them
level up.** You need a pnpm, npm or yarn workspace and Node 22.18 or later, which loads a `.ts`
config as it is. Nothing here calls the network.

```mermaid
flowchart LR
  C["1. write the config"] --> R["2. play a round"] --> U["3. level one up"] --> B["4. show a badge"]
```

The outputs below come from a workspace with four packages: `app-kit` 0.2.0, `beta-forms` 0.3.0,
`date-utils` 1.1.0 and `ui-icons` 1.0.0. Yours show your own packages the same way.

## 1. Write the config

Install it at the repository root:

```sh
npm install --save-dev maturity-score
```

Create `maturity-score.config.ts` next to the root `package.json`, and put one or two of your
package names in `listed`:

```ts
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  // What is scored: every package of the workspace.
  subjects: workspacePackages(),
  // Lowest first. Every package starts on the first level, which has no quests.
  levels: [
    { name: "Egg", icon: "🥚" },
    // Met when the package's version is 1.0.0 or more.
    { name: "Hatchling", icon: "🐣", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
    // Met for the packages you name: your call.
    {
      name: "Ready to fly",
      icon: "🦅",
      quests: { "Well explained": listed(["ui-icons", "beta-forms"]) },
    },
  ],
  // Where the board goes: one badge per package, and the leaderboard.
  outputs: [badgeSvg(), leaderboard()],
});
```

Each quest is a name, the one the badge shows, then the quest with its options.

## 2. Play a round

```sh
npx maturity-score
```

You should see the board:

```
🏆 Maturity, 2026-12-18
🥚 Egg → 🐣 Hatchling → 🦅 Ready to fly

ui-icons    🦅 Ready to fly  top level
date-utils  🐣 Hatchling  ▱ 0/1 · next: Well explained
            └ your call: list it in maturity-score.config.ts
app-kit     🥚 Egg  ▱ 0/1 · next: Grown up
            └ release 1.0.0 (on 0.2.0)
beta-forms  🥚 Egg  ▱ 0/1 · next: Grown up
            └ release 1.0.0 (on 0.3.0)
```

Read it line by line:

- **`ui-icons`** is 1.0.0 and listed: every quest is met, so it is at the top.
- **`date-utils`** is 1.1.0, so it is grown up. Its next quest is `Well explained`, and the line
  under it says what to do.
- **`app-kit`** is 0.2.0: its next quest is to release 1.0.0.
- **`beta-forms`** is listed, but still an Egg. A level counts only once every level below it is
  met, and it is not 1.0.0 yet.

`▱ 0/1` is the XP: the quests met toward the next level.

The round also wrote `.maturity-score/`: one `<id>.svg` badge per package, `README.md` (the
leaderboard, with every quest's answer) and `save.json`.

## 3. Level one up

`date-utils` only needs to be listed. Add it:

```ts
{ name: "Ready to fly", icon: "🦅", quests: { "Well explained": listed(["ui-icons", "beta-forms", "date-utils"]) } },
```

The commit message comes from your version control. Add the git adapter:

```sh
npm install --save-dev @maturity-score/git
```

```ts
import { git } from "@maturity-score/git";

export default defineGame({
  // subjects, levels, outputs as before
  versionControl: git(),
});
```

Play again, this time asking for the commit message:

```sh
npx maturity-score --message
```

```
chore(maturity): date-utils reached Ready to fly 🦅
```

`npx maturity-score` now shows it at the top:

```
date-utils  🦅 Ready to fly  top level
ui-icons    🦅 Ready to fly  top level
```

## 4. Show a badge

Commit `maturity-score.config.ts` and `.maturity-score/`, then show a badge in a README, linked to
the leaderboard:

```md
[![maturity](https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity-score/date-utils.svg)](https://github.com/<owner>/<repo>/blob/main/.maturity-score/README.md)
```

Next: [add a quest from npm, GitHub or Changesets](./how-to.md#add-a-quest-from-a-plugin),
[write your own](./how-to.md#write-your-own-quest), and
[refresh the badges with a pull request](./how-to.md#refresh-the-badges-with-a-pull-request).
