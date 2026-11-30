---
"@shiplane/eas": patch
---

An over-the-air update ships from a CI runner: `eas update` gets the tag as its message, which it
needs off a terminal. A script with its own `--message` runs as written.
