# @starlight-importer/github

## 0.1.3

### Fixes

- The README shows how mature the package is, next to its version and downloads. (https://github.com/arnaud-zg/js-packages/pull/415)
- Updated dependencies [[`93dd0c7`](https://github.com/arnaud-zg/js-packages/commit/93dd0c72aba08e4ddcaad0d7d89465024959a727)]:
  - starlight-importer@0.1.3

## 0.1.2

### Fixes

- The plugin accepts later patches of the package it plugs into, not only the exact version it shipped with. (https://github.com/arnaud-zg/js-packages/pull/408)
- Updated dependencies []:
  - starlight-importer@0.1.2

## 0.1.1

### Fixes

- The README leads with one bold sentence: what you get, then what does it. (https://github.com/arnaud-zg/js-packages/pull/316)

- The README opens with the same badges and family table as every package, and ends with its documentation and changelog. (https://github.com/arnaud-zg/js-packages/pull/315)
- Updated dependencies [[`1ac86d3`](https://github.com/arnaud-zg/js-packages/commit/1ac86d372a23176a59a44257248766bd5872f88f), [`7b06609`](https://github.com/arnaud-zg/js-packages/commit/7b06609e79653732bd263e9a5c096ba2bd6309fd)]:
  - starlight-importer@0.1.1

## 0.1.0

### Features

- Import an older version of the docs beside the latest, under its own folder with a banner, and find each package's Changesets changelog. (https://github.com/arnaud-zg/js-packages/pull/310)

- Reads every shape `doc-compass.json` takes: a folder can be listed as a plain string, and a listed folder whose pages all sit in subfolders, such as `docs/<skill>/` for each skill, gives one group per subfolder, led by its `README.md`. `docs/README.md` stays the home page when `docs` is listed too. (https://github.com/arnaud-zg/js-packages/pull/306)

- Reads a repository with one package at its root, too: its `README.md` is the overview and every page of `docs/` follows, under the package's name. `layout` (`workspace` or `single`, as Shiplane names them) and `name` say it outright; unset, a repository with a pnpm or `package.json` workspace is a workspace. A workspace without `doc-compass.json` reads every folder of `docs/`, and `docs/README.md` is the home page only when there is one. (https://github.com/arnaud-zg/js-packages/pull/304)

- First release. `starlight-importer` imports Markdown docs written for GitHub into Astro Starlight: titles and summaries in frontmatter, links between pages turned into site addresses, an "Edit page" link and a sidebar in reading order. `@starlight-importer/github` is its first source: a repository laid out with `doc-compass.json`, with every link that is not a page pointing at GitHub. (https://github.com/arnaud-zg/js-packages/pull/302)

### Fixes

- Updated dependencies [[`e5e284b`](https://github.com/arnaud-zg/js-packages/commit/e5e284bbfb19a23c5dad609cabdf230a40c5cfa2), [`4ef8710`](https://github.com/arnaud-zg/js-packages/commit/4ef8710bf1e691a2b5d3cec0a718a6a65364e369)]:
  - starlight-importer@0.1.0
