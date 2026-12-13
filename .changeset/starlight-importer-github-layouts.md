---
"@starlight-importer/github": minor
---

Reads a repository with one package at its root, too: its `README.md` is the overview and every page
of `docs/` follows, under the package's name. `layout` (`workspace` or `single`, as Shiplane names
them) and `name` say it outright; unset, a repository with a pnpm or `package.json` workspace is a
workspace. A workspace without `doc-compass.json` reads every folder of `docs/`, and
`docs/README.md` is the home page only when there is one.
