---
"shiplane": minor
"@shiplane/eas": minor
---

Breaking: **mobile apps follow the release path too, with two steps at most.** shiplane asks EAS
what each step has, then picks an over-the-air update or a store build. Users get the version that
was tested, not what `main` holds now. Once `main` moved on, that ship goes through GitHub Actions,
so it needs a `ship.yml`.

`shiplane promote mobile@3.0.0` goes back with an update, or says to release a fix when the native
code changed. `rollout` sets what an update must show before more people get it. `shiplane try`
gives a branch its own update, removed once it is merged and released.

Pull requests: #191, #323, #358, #436, #440
