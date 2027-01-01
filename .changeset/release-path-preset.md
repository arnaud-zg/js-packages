---
"shiplane": minor
---

**A whole release path by its name.** `releasePath` now takes a preset, in `shiplane.config.ts` and
`shiplane.yml`:

- `"early-access"`: `nightly`, `alpha`, `beta` and `rc`, all optional, then `production`.
- `"preview-first"`: `preview`, then `production`, both required.
- `"straight-to-production"`: `production`.

Change only what differs, and write `false` to leave a step out:

```ts
releasePath: {
  preset: "early-access",
  steps: { alpha: false, production: { autoRelease: false } },
},
```

Each step of a preset has `autoRelease`: on `production`, shiplane merges the release PR without a
review. A path you write as a list works as before, with `autoRelease` off.
