---
"shiplane": patch
"@shiplane/npm": patch
"@shiplane/eas": patch
---

A version never ships twice from two terminals. shiplane took a ship still running in another
terminal for a failed one, and shipped it again beside it. It now asks whether that ship still runs,
and stops when there is nobody to ask. For a plugin: `progress` answers `absent` when its platform
has nothing of the version, and `failed` only when the platform saw it fail.
