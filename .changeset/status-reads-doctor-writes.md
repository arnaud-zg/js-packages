---
"shiplane": minor
---

`shiplane status` reads only: it shows each ship as it turned out and writes nothing to GitHub. When
GitHub still shows a ship in progress that ended, it says how many and names `shiplane doctor`,
which records them. `status --json` carries the count as `behind`. A ship records them first, as
before.
