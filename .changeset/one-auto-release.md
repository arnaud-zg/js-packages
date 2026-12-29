---
"shiplane": minor
---

**One option to release without a review: `autoRelease`.** Give it to a step, and once you start a
release there, shiplane opens the release PR, merges it, tags and ships. It works the same from your
laptop and from GitHub Actions. You still type `production` first.

```ts
releasePath: [{ name: "production", autoRelease: true }];
```

It is off by default, and `approval: "required"` still waits for someone else.

Coming from a 0.6.0 release candidate: `flow.autoMerge` is gone, remove it. If a step already has
`autoRelease`, releases from your laptop now merge their PR too.
