# 🌿 @maturity-score/git

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/maturity-score.svg" alt="maturity-score maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-git/README.md"><code>@maturity-score/git</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/git"><img src="https://img.shields.io/npm/v/@maturity-score/git.svg?label=npm" alt="@maturity-score/git npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/git"><img src="https://img.shields.io/npm/dm/@maturity-score/git.svg?label=downloads" alt="@maturity-score/git npm downloads"></a></td></tr>
</table>

</div>

**The git adapter for [maturity-score](../maturity-score/README.md): it reads the release tags and
the remote, and writes a Conventional Commits message for each round that commitlint accepts.**

```ts
import { conventionalCommit, git } from "@maturity-score/git";
import { defineGame } from "maturity-score";

export default defineGame({
  // subjects, levels, outputs…
  versionControl: git({ commitMessage: conventionalCommit({ scope: "deps" }) }),
});
```

`changelog` from `@maturity-score/changesets` reads the tags, the GitHub quests read the remote,
`maturity-score pr` pushes the round on its own branch, and `maturity-score --message` prints the
message:

```
chore(deps): 2 subjects levelled up

- date-utils reached Ready to fly 🦅
- ui-icons reached Hatchling 🐣
```

| Option                              | Default                | Does                                                         |
| ----------------------------------- | ---------------------- | ------------------------------------------------------------ |
| `git({ remote })`                   | `origin`               | the remote the GitHub quests read                            |
| `git({ commitMessage })`            | `conventionalCommit()` | writes the message: `(board) => string`                      |
| `conventionalCommit({ type })`      | `chore`                | the Conventional Commits type                                |
| `conventionalCommit({ scope })`     | `maturity`             | the scope; `""` leaves it out                                |
| `conventionalCommit({ headerMax })` | `100`                  | past it, the header counts level-ups and the body lists them |

## 📚 Documentation

| If you want to…                    | Read                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| learn the game this adapter serves | 🏆 [maturity-score](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md)           |
| learn by doing, from scratch       | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)                   |
| get a specific task done           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)                |
| look up a command, field or rule   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md#version-control) |
| understand why it works this way   | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md)             |
| see what changed in each release   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-git/CHANGELOG.md)         |
