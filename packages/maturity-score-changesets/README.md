# 📜 @maturity-score/changesets

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th><th>Maturity</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td><td rowspan="2"><a href="https://github.com/arnaud-zg/js-packages/blob/main/.maturity-score/README.md"><img src="https://raw.githubusercontent.com/arnaud-zg/js-packages/main/.maturity-score/maturity-score.svg" alt="maturity-score maturity"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-changesets/README.md"><code>@maturity-score/changesets</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/changesets"><img src="https://img.shields.io/npm/v/@maturity-score/changesets.svg?label=npm" alt="@maturity-score/changesets npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/changesets"><img src="https://img.shields.io/npm/dm/@maturity-score/changesets.svg?label=downloads" alt="@maturity-score/changesets npm downloads"></a></td></tr>
</table>

</div>

**Calm API, a [maturity-score](../maturity-score/README.md) quest: out for a while, releasing, and
nothing breaking.** It reads the release tags (`<name>@<version>`) and the lead package's
`CHANGELOG.md`, as Changesets writes them.

```ts
import { changelog } from "@maturity-score/changesets";

quests: { "Calm API": changelog({ outFor: 3, months: 3, minReleases: 3 }) }
```

| Option        | Default | Means                              |
| ------------- | ------- | ---------------------------------- |
| `outFor`      | `3`     | months since the first release     |
| `months`      | `3`     | the window releases are counted in |
| `minReleases` | `3`     | releases needed in the window      |

A release is breaking when its CHANGELOG entry starts with `Breaking:`, or when it is a major after
`1.0.0`. Evidence reads `1 more release (2 in 3 months)`, `out for 3 months on 2027-01-31` or
`breaking 0.3.0 on 2026-11-14: calm again on 2027-02-14`. It reads the tags through the game's
`versionControl`, such as `git()` from `@maturity-score/git`; the release job then needs them:
`actions/checkout` with `fetch-depth: 0`.

## 📚 Documentation

| If you want to…                    | Read                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| learn the game this quest plays in | 🏆 [maturity-score](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md)          |
| learn by doing, from scratch       | 🚀 [Tutorial](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/tutorial.md)                  |
| get a specific task done           | 🛠️ [How-to guides](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/how-to.md)               |
| look up a command, field or rule   | 📖 [Reference](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/reference.md)                |
| understand why it works this way   | 💡 [Explanation](https://github.com/arnaud-zg/js-packages/blob/main/docs/maturity-score/explanation.md)            |
| see what changed in each release   | 📜 [Changelog](https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-changesets/CHANGELOG.md) |
