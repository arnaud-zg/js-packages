---
"shiplane": minor
"@shiplane/github": patch
"@shiplane/fly": patch
"@shiplane/eas": patch
"@shiplane/cloudflare-pages": patch
---

On a CI runner, `shiplane ship` ships every unit even when one fails and writes a result table to
the run page. `shiplane doctor --ci` checks each tool and secret the runner needs, such as
`GH_TOKEN`, and installs a missing flyctl.
