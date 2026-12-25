---
"shiplane": minor
"@shiplane/npm": minor
---

**Safer npm publishing, with no npm secret.** On GitHub Actions, npm trusted publishing is now the
only supported way: before anything is written, a run checks npm trusts it and prints the command
that sets it up. An npm token alone no longer works there.

With `npmPackageRegistry({ staged: true })`, a version goes public only once a maintainer approves
it on npmjs.com, and shiplane waits for it. From your machine, one one-time code publishes every
package: shiplane asks for it once, or takes `--otp <code>`.

Pull requests: #171, #183, #232, #339, #354, #379, #381, #395
