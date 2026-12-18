---
"shiplane": patch
"@shiplane/git": patch
---

Reading what each step runs is about four times faster. Shiplane no longer fetches origin once per
package and step to learn the current commit. It now checks the uploads that wait for approval all
at once instead of one after the other. On a repository with 25 packages, `shiplane status` went
from 34 seconds to 9.
