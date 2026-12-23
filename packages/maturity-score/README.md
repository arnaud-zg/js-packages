# 🏆 maturity-score

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td><td rowspan="5"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/maturity-score.svg" alt="maturity-score maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-changesets/README.md"><code>@maturity-score/changesets</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/changesets"><img src="https://img.shields.io/npm/v/@maturity-score/changesets.svg?label=npm" alt="@maturity-score/changesets npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/changesets"><img src="https://img.shields.io/npm/dm/@maturity-score/changesets.svg?label=downloads" alt="@maturity-score/changesets npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-git/README.md"><code>@maturity-score/git</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/git"><img src="https://img.shields.io/npm/v/@maturity-score/git.svg?label=npm" alt="@maturity-score/git npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/git"><img src="https://img.shields.io/npm/dm/@maturity-score/git.svg?label=downloads" alt="@maturity-score/git npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-github/README.md"><code>@maturity-score/github</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/github"><img src="https://img.shields.io/npm/v/@maturity-score/github.svg?label=npm" alt="@maturity-score/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/github"><img src="https://img.shields.io/npm/dm/@maturity-score/github.svg?label=downloads" alt="@maturity-score/github npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-npm/README.md"><code>@maturity-score/npm</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/npm"><img src="https://img.shields.io/npm/v/@maturity-score/npm.svg?label=npm" alt="@maturity-score/npm npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/npm"><img src="https://img.shields.io/npm/dm/@maturity-score/npm.svg?label=downloads" alt="@maturity-score/npm npm downloads"></a></td></tr>
</table>

</div>

**Show how far each package can be trusted, and the one thing to do next: each one climbs levels you
choose by meeting yes-or-no quests, and a badge shows where it stands.**

A score like 73/100 tells nobody what to fix. A level and its next quest do:

```
🥚 Egg  ▰▰▱ 2/3 · next: Calm API
```

## See it on four packages

Three levels, two quests: a package grows up at 1.0.0, and is ready to fly once you list it as well
explained.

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
  subjects: workspacePackages(),
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Hatchling", icon: "🐣", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
    {
      name: "Ready to fly",
      icon: "🦅",
      quests: { "Well explained": listed(["ui-icons", "beta-forms"]) },
    },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
```

`pnpm maturity-score` prints the board, and writes one badge per package:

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

| Package    | Version | Listed | Level           | Why                                                    |
| ---------- | ------- | ------ | --------------- | ------------------------------------------------------ |
| ui-icons   | 1.0.0   | yes    | 🦅 Ready to fly | every quest met                                        |
| date-utils | 1.1.0   | no     | 🐣 Hatchling    | grown up, not listed yet                               |
| app-kit    | 0.2.0   | no     | 🥚 Egg          | not 1.0.0 yet                                          |
| beta-forms | 0.3.0   | yes    | 🥚 Egg          | listed, but a level counts only once the ones below do |

**A level is reached when its quests, and every quest of the levels below, are met.** So
`beta-forms` stays an Egg: it can't skip being grown up.

## Start

```sh
npm install --save-dev maturity-score
npx maturity-score setup
```

1. **Paste the table it prints** in your main README: every package, with its badge.
2. **Commit** `maturity-score.config.ts`, `.maturity-score/` and the README.
3. **Keep the badges fresh**: on GitHub, a workflow can
   [refresh them by themselves](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md#refresh-the-badges-by-themselves).

Quests from npm, GitHub and Changesets come as plugins (`@maturity-score/npm`, `/github`,
`/changesets`); the repository's tags, remote and commit message come from `@maturity-score/git`. A
quest of your own is one function. This repository
[plays it on its own packages](https://github.com/arnaud-zg/js-packages/blob/main/maturity-score.config.ts).

## 📚 Documentation

| If you want to…                                                    | Read                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| learn by doing, from scratch                                       | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)       |
| add a plugin quest, write your own, show badges, run it on release | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)    |
| look up a quest, option or command                                 | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md)     |
| understand why it works this way                                   | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md) |
| see what changed in each release                                   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/CHANGELOG.md) |
