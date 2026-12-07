---
"shiplane": patch
"@shiplane/changesets": patch
---

A release split into several release PRs no longer stops with `ENOENT ... release-status-*.json` or
loses changeset files: each PR is planned in turn, and a failing `changeset status` names the
command.
