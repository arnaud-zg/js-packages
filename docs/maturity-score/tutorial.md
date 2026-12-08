[🏠 Home](../../README.md) · [📚 Docs](../README.md) · `maturity-score`: **🚀 Tutorial** ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · [💡 Explanation](./explanation.md)

# 🚀 `maturity-score`: Play your first round

**In 3 steps your packages get a level, a badge and their next quest.** You need a pnpm, npm or yarn
workspace and Node 22.18 or later, which loads a `.ts` config as it is.

```mermaid
flowchart LR
  C["1. maturity.config.ts"] --> R["2. maturity"] --> B["3. a badge in the README"]
```

## 1. Write the config

The same file, played by a test:
[`examples/maturity.config.ts`](../../packages/maturity-score/examples/maturity.config.ts).

`maturity-score` is private for now: add it as a workspace dependency of the repository root.

```ts
// maturity.config.ts, at the repository root
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  subjects: workspacePackages(),
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Hatchling", icon: "🐣", quests: { "Well explained": listed(["my-lib"]) } },
    { name: "Ready to fly", icon: "🦅", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
```

## 2. Play a round

```sh
pnpm maturity
```

You should see the board: each package's level, its XP toward the next level, its next quest and
what that quest says.

```
🏆 Maturity, 2026-12-08
🥚 Egg → 🐣 Hatchling → 🦅 Ready to fly

my-lib     🐣 Hatchling  ▱ 0/1 · next: Grown up
           └ release 1.0.0 (on 0.2.0)
other-lib  🥚 Egg  ▱ 0/1 · next: Well explained
           └ your call: list it in maturity.config.ts
```

The round also writes `.maturity/`: one `<id>.svg` badge per package, `README.md` (the leaderboard)
and `save.json`.

## 3. Show a badge

Commit `.maturity/`, then show a badge in a README, linked to the leaderboard:

```md
[![maturity](https://raw.githubusercontent.com/<owner>/<repo>/main/.maturity/my-lib.svg)](https://github.com/<owner>/<repo>/blob/main/.maturity/README.md)
```

To refresh it on every release, see
[Play a round after each release](./how-to.md#play-a-round-after-each-release).
