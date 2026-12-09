# 📈 @maturity-score/npm

<img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
<img src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/ESM-Ready-green" alt="ESM Ready">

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

<table>
<tr><th>Library</th><th>Version</th><th>Downloads</th></tr>
<tr><td><a href="https://github.com/arnaud-zg/packages/blob/main/packages/maturity-score/README.md"><code>maturity-score</code></a></td><td><img src="https://img.shields.io/badge/npm-private-lightgrey" alt="maturity-score is not on npm yet"></td><td>–</td></tr>
<tr><td><a href="https://github.com/arnaud-zg/packages/blob/main/packages/maturity-score-npm/README.md"><code>@maturity-score/npm</code></a></td><td><img src="https://img.shields.io/badge/npm-private-lightgrey" alt="@maturity-score/npm is not on npm yet"></td><td>–</td></tr>
</table>
