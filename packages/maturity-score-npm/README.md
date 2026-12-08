# 📈 @maturity-score/npm

**Popular, a [maturity-score](../maturity-score/README.md) quest: npm downloads a month, several
full months in a row.** It reads the public npm downloads API for the lead package; a family's
plugins never count.

```ts
import { npmDownloads } from "@maturity-score/npm";

quests: {
  Popular: npmDownloads({ perMonth: 5000, months: 3 });
}
```

| Option     | Default                 | Means                         |
| ---------- | ----------------------- | ----------------------------- |
| `perMonth` | `5000`                  | downloads needed each month   |
| `months`   | `3`                     | full calendar months in a row |
| `registry` | `https://api.npmjs.org` | the downloads API             |

Evidence reads `542 · 98 · 1,914 a month, needs 5,000 each`, oldest month first. A package npm does
not know is `not on npm`; any other error throws, so the last answer is kept.
