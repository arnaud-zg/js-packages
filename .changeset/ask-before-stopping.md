---
"shiplane": minor
---

Ctrl-C during a deploy or publish from this machine asks before stopping: type `stop` to end the
release, anything else keeps it going. The running command no longer sees the terminal's Ctrl-C, so
an accidental one cuts nothing off; it reads no keyboard input either. With no terminal, or on
SIGTERM, shiplane stops at once. A Ctrl-C at any typed confirmation now answers no instead of
leaving the question waiting. `Shell` gains `interrupt` and the `shielded` run option.
