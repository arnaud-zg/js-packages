# 📜 @maturity-score/changesets

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">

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
`breaking 0.3.0 on 2026-11-14: calm again on 2027-02-14`. The release job needs the tags:
`actions/checkout` with `fetch-depth: 0`.

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><img src="https://img.shields.io/badge/npm-private-lightgrey" alt="maturity-score is not on npm yet"></td><td>–</td></tr>
<tr><td><a href="https://github.com/arnaud-zg/packages/blob/main/packages/maturity-score-changesets/README.md"><code>@maturity-score/changesets</code></a></td><td><img src="https://img.shields.io/badge/npm-private-lightgrey" alt="@maturity-score/changesets is not on npm yet"></td><td>–</td></tr>
</table>
