# 🐙 @maturity-score/github

<div align="center">

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">
<img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22">

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><a href="https://www.npmjs.com/package/maturity-score"><img src="https://img.shields.io/npm/v/maturity-score.svg?label=npm" alt="maturity-score npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=maturity-score"><img src="https://img.shields.io/npm/dm/maturity-score.svg?label=downloads" alt="maturity-score npm downloads"></a></td></tr>
<tr><td><a href="https://github.com/arnaud-zg/js-packages/blob/main/packages/maturity-score-github/README.md"><code>@maturity-score/github</code></a></td><td><a href="https://www.npmjs.com/package/@maturity-score/github"><img src="https://img.shields.io/npm/v/@maturity-score/github.svg?label=npm" alt="@maturity-score/github npm version"></a></td><td><a href="https://npm-stat.com/charts.html?package=@maturity-score/github"><img src="https://img.shields.io/npm/dm/@maturity-score/github.svg?label=downloads" alt="@maturity-score/github npm downloads"></a></td></tr>
</table>

</div>

**Two [maturity-score](../maturity-score/README.md) quests read from GitHub: Bug free, and Has
friends.** A package is found by its `pkg: <name>` label and its folders.

```ts
import { githubIssues, outsidePeople } from "@maturity-score/github";

quests: {
  "Bug free": githubIssues({ labels: ["bug", "priority: high"], months: 3 }),
  "Has friends": outsidePeople({ min: 5 }),
}
```

| Quest           | Met when                                                                                                   | Options                              |
| --------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `githubIssues`  | no issue carrying every one of `labels` is open, and none was opened in the last `months`                  | `labels`, `months`, `packageLabel`   |
| `outsidePeople` | `min` people opened a `pkg:` issue or wrote a commit in its folders, not the owner, `maintainers` or a bot | `min`, `maintainers`, `packageLabel` |

Both take `repo` (`owner/name`; default `GITHUB_REPOSITORY`, else the `origin` remote). Set
`GITHUB_TOKEN` or `GH_TOKEN`: without one GitHub allows 60 requests an hour. Locally:
`GH_TOKEN=$(gh auth token) pnpm maturity-score`.
