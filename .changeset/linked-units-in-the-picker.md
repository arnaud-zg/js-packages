---
"shiplane": minor
---

**Picking a unit picks what goes with it.** `pnpm shiplane` now also ticks the units of the same
changeset and the ones it uses, each with why, and sends them to the same step. Untick any of them
to leave it out: its row says what that costs. Before, an app could ship a package's code while the
package's changelog stayed behind, with nothing to warn you.
