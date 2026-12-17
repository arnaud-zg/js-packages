---
"shiplane": minor
---

With `watch: true`, a ship at a terminal waits for the approval it asked for, such as a version
staged on npm: it asks the platform every 20 seconds for up to ten minutes, closes the deployment as
a success once the version is out and prints its page, or as failed once the platform is sure the
upload is gone. q, Enter, Ctrl-C or the ten minutes leave the record to the next command, said in
one line. Nothing waits without a terminal or on a CI runner.
