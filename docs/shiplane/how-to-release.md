[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Release** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: release

Pick a version, see it first, promote it, and retry when a ship fails. Every option named here is in
the [Reference](./reference.md).

- [Pick from a long list](#pick-from-a-long-list)
- [Fix a build that stops the release](#fix-a-build-that-stops-the-release)
- [Force another version](#force-another-version)
- [See every command first](#see-every-command-first)
- [Promote to production](#promote-to-production)
- [Widen a production rollout](#widen-a-production-rollout)
- [Stop a release that is running](#stop-a-release-that-is-running)
- [Retry a failed release](#retry-a-failed-release)

## Pick from a long list

With more than 15 units, `pnpm shiplane` and `pnpm shiplane promote` ask by parent folder:

```text
◆  What do you want to release to preview? Greyed units have nothing to release.
│  42 of 44 selected · 2 with changesets, 40 first release
│  ❯ ▾ ◼ apps/  2/2 selected · 2 with changesets, 2 with nothing to release
│        ◼ shop (1 changeset)
│        ◼ admin (2 changesets)
│        ◻ blog (0.3.0 is on preview, nothing new)
│        ◻ docs (nothing new)
│    ▸ ◼ packages/  40/40 selected · 40 first release
│  ↑/↓ move • →/← open or close a folder • space select • a all or none
│  enter confirm • esc cancel
└
```

- **A folder opens when it holds more than first releases.** One with only first releases or nothing
  to release starts closed. Its row still counts what is selected, and why.
- **Space on a folder** selects all of it, or none when all of it was. `◧` is a folder partly
  selected. Greyed units stay out.
- **Units with something new come first** in their folder, then first releases, then greyed ones.
- **First releases start ticked**, as in a short list. To leave 40 of them out, press space on their
  folder.

`--yes` and a run without a terminal ask nothing and take everything pending.

## Fix a build that stops the release

Every picked unit builds before a release writes anything. When one fails, shiplane shows the end of
its output and stops:

```text
✗ build shop failed: pnpm run build in apps/shop exited with 1, the steps after it did not run.
    │ src/cart.ts(12,3): error TS2322
    Nothing was written: no release PR, tag or publish. Fix the build, then run:
    shiplane
```

Fix it and run `pnpm shiplane` again, or untick that unit. When a unit has a `build` script that a
release should not run, give it another command with `buildCommand:` in its `shiplane.unit.yml`.
What runs is in the [reference](./reference.md#build-before-a-release).

## Force another version

When everything a release moves lands on one version, `pnpm shiplane` asks for it, with the computed
version selected:

```text
◆  Release these to preview as (Esc cancels)
│  ○ 1.0.0  major
│  ● 0.5.0  minor, computed
│  ○ 0.4.1  patch
```

Enter releases the computed version. Pick another and it asks why, in one line:

```text
◆  Why 1.0.0? Tell users what changed, in one line.
│  Drops subjectsSince from SourceControlPort
```

Esc or an empty line goes back to the versions. The line reaches the changelog, the release PR and
the release notes, as
`Version forced to 1.0.0 instead of 0.5.0: Drops subjectsSince from SourceControlPort`. Everything
the release moves takes the forced version, a whole fixed group included, and a changeset's own bump
gives way when you go lower.

- **Units moving to different versions** get a plain yes: untick the others to force one.
- **`--yes` and a run without a terminal** keep the computed version.
- **An open release PR** has its version already: close it and run `pnpm shiplane` to change it.
- **A release PR replaced because main moved** starts again from the computed version, so force it
  again. `--yes` will not ask.
- **Versioning that cannot land there**, a peer dependency pulling a unit further, stops with
  `Can't force` and writes nothing.

## See every command first

```sh
pnpm shiplane ship --dry-run        # preview
pnpm shiplane promote --dry-run     # production
```

Nothing runs. It prints the release order, then each command, both ways.

## Promote to production

```sh
pnpm shiplane promote
```

Type `production` when asked. Web apps redeploy the tag preview runs; the mobile app may first open
a PR moving its production version, then build after you merge it.

## Widen a production rollout

Run `pnpm shiplane promote` again and pick the mobile app. It shows the rollout, its launches and
crashes, and suggests the next step: 25%, 50%, everyone, stay, or roll back.

## Stop a release that is running

Press Ctrl-C, then type `stop`. The command running is cut off and its deployment marked failed. A
Ctrl-C by accident is harmless: answer anything else and the release goes on. See
[Safety](./reference.md#safety).

## Retry a failed release

```sh
pnpm shiplane
```

Run the same command again. It reads what is already done and skips it: an open release PR is picked
up, a pushed tag is not made twice, notes already published are kept. Only the step that failed runs
again.

A unit whose ship failed comes back ticked in the first question, as `released, not on preview yet`
(`not live yet` for a package, `never reached preview: retry` for a mobile app). Press Enter and it
goes straight to the ship.

To redeploy one unit without the questions:

```sh
pnpm shiplane ship my-api                      # add --channel production for production
```

If the unit is greyed out as `deploying already`, a GitHub deployment is still marked in progress.
Find its run with `gh run list --limit 5` and rerun it from GitHub.

### A release PR goes out of date

A release PR goes out of date when the host can no longer merge it, such as after another release PR
changed the same changelog, or when main gained work other than releases since it opened, so its
changelog misses that work. shiplane checks each one at the start of a run and after every merge,
says why, and asks:

```
  ! #13 is out of date: #12 merged first and changed the same files.
      both changed  apps/expo/CHANGELOG.md, packages/app/CHANGELOG.md
      #13 only holds what shiplane wrote, so it can be written again from main.

◆  #13
│  ● Version it again from main   opens a new PR, closes #13 (its branch is kept)
│  ○ Leave it                     you fix #13 by hand
```

**Version it again from main** pulls main, versions the apps #13 released from the changesets still
pending, and opens that as a new PR. Only then does #13 close, with a comment pointing to the new
one; its branch is kept, so reopening #13 brings it back. Nothing existing is overwritten,
force-pushed or deleted. It writes nothing, and says why, when:

- #13 holds a commit shiplane didn't make: `✗ #13 has a commit shiplane didn't make: …`
- main already released everything #13 held: `○ #13 has nothing left to release: … Close #13.`

**Leave it** changes nothing and says what to do:

```
  ○ Left #13. It has to be fixed by hand:
      gh pr checkout 13 && git merge origin/main
      fix the conflicts, commit, git push
    Then run shiplane: it sees #13 fixed and offers to merge it.
```

`--yes` versions it again without asking, and says so. Without a terminal and without `--yes`, it is
left, with the same lines. While a PR cannot merge, the wait offers no merge key.

The next run says where #13 stands before anything else: `↻ #13 merges cleanly: ready to merge.`
when it was fixed, the same question when it still cannot merge, and, once it is merged,
`↻ Picking up a merged release` with the tags and the ship left to do. Each unit is tagged on the
release commit whose own `package.json` change moved it to that version, whatever the title names or
counts; a release merged before this reads its title as it always did.

One run opens one release PR, whatever it moves. Its title names the apps and counts the packages,
`chore(release): web 2.1.0, api 1.4.0, mobile 3.0.0 with 24 packages`; its commit body holds one
`name old -> new` line per unit. The PR body tables what deploys or builds, lists the release-only
packages in one collapsed list and shows each app's notes collapsed. A package's notes stay in its
CHANGELOG.md and the release published with its tag.

### A ship failed after its tag

Once pushed, a tag and its release notes are the release: keep them. A failed ship says so:

```
    api@0.3.1 stays released: keep its tag and release notes, nothing needs deleting.
    Run shiplane again: it offers api@0.3.1 again
    A fix to its own code needs a new version instead.
```

Fix what failed outside the code (a secret, a token, the workflow), then run shiplane: it ships the
same tag, and what already went out is skipped. A fix to the unit's code is a new changeset and a
new version; the failed one stays as it was.

### A mobile build failed and main moved on

```sh
pnpm shiplane ship expo
```

When a version never reached preview and main has moved since its tag, it offers that version again,
exactly as released:

```
  expo 0.6.0 didn't reach preview: the iOS build failed 2h ago.
  main has 3 commits since its tag (apps/expo/app.config.ts, packages/app/src/home.tsx).
◆  What should ship?
│  ● Retry 0.6.0 exactly as released
│  ○ Release the new code instead (pnpm changeset, then shiplane)
│  ○ Cancel
```

With nothing for the version on EAS, it asks
`Did the last attempt to ship 0.6.0 fail before it got this far?` instead. A retry ships the tag's
commit, never main, so it runs through GitHub Actions, where the ship workflow checks out the tag:
this machine ships only its checkout, and main has moved past the tag (`main moved past it` says
which files). Picking Retry is the go-ahead: no other question follows.

Each platform gets only what it misses, read from EAS:

```text
tag ✓, release notes ✓, Android ✓ build 42, iOS ✗ failed → build iOS, then submit
```

| The platform                           | shiplane                              |
| -------------------------------------- | ------------------------------------- |
| finished its build, failed to submit   | submits again, nothing else           |
| is still building                      | leaves it to finish                   |
| failed to submit, main changed only JS | still offers the submission           |
| already took the tag's update          | counts it as done: nothing is offered |

Tags, release notes and PR comments already made are not made twice.

With no terminal, or on CI, it refuses and says the retry is there in a terminal. Preview only, and
never when main is behind the last preview build.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
wires one adapter per port and ships an API on Fly and a site on Cloudflare Pages;
`packages/shiplane-integration/src/__tests__/examples.e2e.test.ts` runs it.
