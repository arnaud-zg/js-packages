---
"shiplane": patch
---

A changeset that names its packages without quotes, such as `api: minor` or `'@acme/web': patch`,
now counts as pending: the release PR opens for it, and a unit it names is no longer tagged as a
first release at its current version.
