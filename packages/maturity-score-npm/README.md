# 📈 @maturity-score/npm

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-npm/README.md"><code>@maturity-score/npm</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/npm"><img src="https://img.shields.io/npm/v/@maturity-score/npm.svg?label=npm" alt="@maturity-score/npm npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/npm"><img src="https://img.shields.io/npm/dm/@maturity-score/npm.svg?label=downloads" alt="@maturity-score/npm npm downloads"></a></td></tr>
</table>

</div>

**Popular, a [maturity-score](../maturity-score/README.md) quest: npm downloads a month, several
full months in a row.** It reads the public npm downloads API for the lead package; a family's
plugins never count.

```ts
import { npmDownloads } from "@maturity-score/npm";

quests: {
  Popular: npmDownloads({ perMonth: 5000, months: 3 });
}
```

| Option     | Default | Means                         |
| ---------- | ------- | ----------------------------- |
| `perMonth` | `5000`  | downloads needed each month   |
| `months`   | `3`     | full calendar months in a row |

Evidence reads `542 · 98 · 1,914 a month, needs 5,000 each`, oldest month first. A package npm does
not know is `not on npm`; any other error throws, so the last answer is kept.

## 📚 Documentation

| If you want to…                    | Read                                                                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| learn the game this quest plays in | 🏆 [maturity-score](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md)   |
| learn by doing, from scratch       | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)           |
| get a specific task done           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)        |
| look up a command, field or rule   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md)         |
| understand why it works this way   | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md)     |
| see what changed in each release   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-npm/CHANGELOG.md) |
