---
"@starlight-importer/github": minor
---

Reads every shape `doc-compass.json` takes: a folder can be listed as a plain string, and a listed
folder whose pages all sit in subfolders, such as `docs/<skill>/` for each skill, gives one group
per subfolder, led by its `README.md`. `docs/README.md` stays the home page when `docs` is listed
too.
