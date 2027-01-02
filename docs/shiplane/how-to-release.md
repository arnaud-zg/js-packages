[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Release** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: release

Two commands, on `main`:

```sh
pnpm shiplane            # release what is new on main, to the first step
pnpm shiplane promote    # take that same version to the next step, up to your users
```

Not sure where you are? `pnpm shiplane status` says what each step runs and what to run next.

**Every release:** [ship what is new](#ship-what-is-new) · [ship a fix](#ship-a-fix) ·
[next step](#take-it-to-the-next-step) · [release to your users](#release-to-your-users) ·
[go back](#go-back-to-an-older-version) · [skip a step](#skip-a-step) ·
[see every command first](#see-every-command-first)

**When something happens:** [run it again](#run-it-again) ·
[main moved on](#main-moved-on-since-the-first-step) · [it stopped](#it-stopped-what-now) ·
[stop it yourself](#stop-a-release-that-is-running) ·
[a build fails](#fix-a-build-that-stops-the-release) ·
[the release PR is out of date](#a-release-pr-goes-out-of-date) ·
[a mobile build failed](#a-mobile-build-failed-and-main-moved-on)

**Less often:** [force another version](#force-another-version) ·
[pick from a long list](#pick-from-a-long-list) ·
[merge without a review](#merge-release-prs-without-a-review) ·
[reach more users of a mobile update](#reach-more-users-of-a-mobile-update)

The examples use the path `staging → production`. [Choose yours](./how-to-release-path.md).

## Ship what is new

Merge your change with its changeset, then run `pnpm shiplane`. One tree asks what to release, and
where:

```text
$ pnpm shiplane
◆  What do you want to release, and where?
│  3 of 5 selected · 3 to release
│    ▾ ◻ apps/  0/1 selected · 1 to release
│        ◻ site
│    ▾ ◧ packages/  3/4 selected · 4 to release
│        ◼ cli
│          ◼ cli-git
│          ◼ cli-npm
│  ❯         Where do these 3 go?
│            ○ beta
│            ○ rc  1.3.0-rc.1, 2 h ago · continue here
│            ○ production  1.2.0, 9 days ago · skips beta, users get it
│        ◻ sdk
```

1. Press space on what you want: on a unit, on a folder for all of it, or `a` for everything. Units
   that always release together are under each other: picking one picks them all.
2. Press Enter. Each unit without a step is asked its own, one at a time, under its own row. Pick
   with the arrows, then Enter. No step is selected for you, even when there is only one.
3. Press Enter once more to confirm.

Each thing can go to its own step: a step picked for one is given only to what came with it. To
change a step, press → on the unit.

### What comes with a unit

Picking a unit picks what is linked to it too: the units of the same changeset, and those it uses
that have something to release. Each says why:

```text
│    ▾ ◼ apps/  1/1 selected · 1 to release
│        ◼ mobile
│    ▾ ◧ packages/  2/3 selected · 3 to release
│        ◼ advice-kit (same changeset as mobile)
│        ◻ ui ! mobile ships its code, its changelog waits
│        ◼ tokens (mobile uses it)
```

Press space on one to leave it out, as `ui` here: it says what that costs, and its changes stay
pending. Leave `mobile` out, and what came only with it goes too.

To pick alone from the start, run `pnpm shiplane --only`. In a GitHub Actions run, tick `only`.

Units that cannot go yet are greyed out, with why. Once you confirm, test steps ship first and your
users last. Runs started on your CI pipeline go on while the next step starts, and all are followed
together at the end. If a test step fails to start, or fails on this machine, the release to your
users does not start; a run that fails later on CI does not stop it.

To send everything to one step, name it: `pnpm shiplane --to rc`. A script has to: with `--yes` or
no terminal, shiplane stops when several steps are possible. It never picks one for you.

The first required step makes the version: it opens the release PR and waits for your merge, or
[merges it by itself](#merge-release-prs-without-a-review). Then it tags `1.3.0` and ships it. An
[optional step](./how-to-release-path.md#let-a-step-be-skipped) ships a test version, such as
`1.3.0-rc.0`, and leaves your changesets pending.

## Ship a fix

Merge the fix with its changeset, then run the same command. The fix gets its own version:

```text
$ pnpm shiplane
◇  What do you want to release, and where?
│  apps/ site → staging
  ✓ site@1.3.1 is shipping to staging
```

`1.3.0` stays where it is. Your users go from `1.2.0` to `1.3.1`, and its release notes cover both.

## Take it to the next step

`pnpm shiplane promote` lists the versions that are ready, and ships the same tag:

```text
$ pnpm shiplane promote
◇  What do you want to promote to production?
│  apps/ site
  ✓ staging runs site@1.3.0
◆  Promote site 1.3.0 to production? Type "production":
```

- **Ready** means the step before runs it. One that failed there is not in the list.
- **`main` can move on.** What merged since stays out, and waits for the next version.
- **One app never holds back another.** What you leave out stays ready for later.

## Release to your users

The last step is where your users are, so you type its name. Their release notes and the GitHub
Release come out then, and cover every version they skipped.

## Go back to an older version

Name the version. It ships again from its tag:

```text
$ pnpm shiplane promote site@1.2.0
  ! production goes back from 1.3.0 to site@1.2.0. Data does not go back.
◆  Promote site 1.2.0 to production? Type "production":
```

`1.3.0` is not offered again, unless you name it. Then release a fix as usual.

| Host                     | How it goes back                                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare, GitHub Pages | Builds the older tag and publishes it                                                                                                         |
| Fly                      | Builds and deploys the older tag. Undo a database change yourself                                                                             |
| npm                      | Moves `latest` back to it. From GitHub Actions, first tick **Allow npm dist-tag** in the package's trusted publisher, with npm 11.21 or later |
| EAS                      | An update with the older code. When native code changed since, stores refuse it: release a fix                                                |

The same command ships the version a step has already, such as after a secret changed.

## Skip a step

Only an [optional step](./how-to-release-path.md#let-a-step-be-skipped) can be skipped, and it never
stops you. Pick the step after it, and shiplane says what was not tested:

```text
$ pnpm shiplane --to staging
  ! Skips testing: never tested there
```

A required step can't be skipped. The tree shows what comes after it greyed out, with why and an
example:

```text
│  ❯         Where?
│            ○ staging
│            ○ production  not yet: staging is required first
│              Example: pnpm shiplane --to staging, then pnpm shiplane --to production
│              To allow skipping, in releasePath: { name: "staging", optional: true }
```

`--to` says the same:

```text
$ pnpm shiplane --to production
  ✗ Can't go to production yet: staging is required first.
    Example: pnpm shiplane --to staging, then pnpm shiplane --to production
    To allow skipping, in releasePath: { name: "staging", optional: true }
```

## See every command first

```sh
pnpm shiplane --dry-run
pnpm shiplane promote --dry-run
```

Nothing runs. It prints the version, the release order, then each command, from this machine and
from CI.

## Run it again

Run the same command again whenever you are not sure. What is done is skipped: an open release PR is
picked up, a tag is never made twice.

| It finds                  | It does                                      |
| ------------------------- | -------------------------------------------- |
| A ship still running      | Says so and stops. A second one never starts |
| A ship that failed        | Offers the same version again                |
| An open release PR        | Goes on from its merge                       |
| Nothing new for this step | Says so, and names the next command          |
| A ship nobody can tell of | Asks you if it is running. It never guesses  |

A failure outside the code, such as a missing secret: fix it, then run shiplane again. When units
that release together stopped part way, only those left ship, at the same version. A fix to the code
is a new changeset, and gets a new version.

To ship your users' version again by hand, name where it goes:

```sh
pnpm shiplane ship api --channel fly/production
```

## Main moved on since the first step

Promote anyway. It ships the tag that was tested, from a checkout of it:

```text
$ pnpm shiplane promote
  ✓ staging runs site@1.3.0
◆  Promote site 1.3.0 to production? Type "production":
```

What merged since waits. To send it too, release it to `staging` first.

When nothing is ready, promote says why:

```text
$ pnpm shiplane promote
  Nothing can go to production yet: staging is required first.
    Example: pnpm shiplane --to staging, then pnpm shiplane --to production
    To allow skipping, in releasePath: { name: "staging", optional: true }
  Next: pnpm shiplane
```

## It stopped: what now?

| It says                                             | Do                                                         |
| --------------------------------------------------- | ---------------------------------------------------------- |
| `You're on feat/login: releases start from main`    | Switch to `main`, or [try the branch](./how-to-try.md)     |
| `Can't read GitHub deployments … Nothing shipped`   | Check your network and `gh auth status`, then run it again |
| `… was cut off … can't say if it finished`          | Look at the app, then answer the question                  |
| `Is … still shipping, such as in another terminal?` | Look at your other terminals: `No` ships the version again |
| `deployApps is now releasePath. Write: …`           | Paste the line it gives in your config                     |
| `production is where users are`                     | Run it in a terminal: `--yes` never ships to users         |
| `staging looks unwell`                              | Run it in a terminal: a person decides whether to go on    |

## Stop a release that is running

Press Ctrl-C, then type `stop`. The command running is cut off and its deployment marked failed. A
Ctrl-C by accident is harmless: answer anything else and the release goes on. See
[Safety](./reference.md#safety).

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

## A release PR goes out of date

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

Only the units you pick are tagged and shipped, with the ones linked to them:

- the ones their release PR moves with them;
- the ones they depend on, when that version is merged and not released yet. The last question names
  them: `+ sdk 1.2.0 goes too: what you picked depends on it`.

A GitHub Actions run takes along what is linked to the units it names, and says each:

```text
  + advice-kit goes too: released with mobile
  + ui goes too: mobile uses it
  · admin waits: released with mobile, but it ships to cloudflare-pages
```

Linked means named in the same changeset, or used by one that goes. It stops at one shared
changeset: what shares another one with `advice-kit` waits. An app of another destination waits for
its own run.

A package nothing deploys goes too, whatever step the release starts at: it gets its version, tag
and changelog with the app.

With `pnpm shiplane promote cli`, nothing is added to your list. It stops instead, and gives the
list to use. An exact version such as an older `cli@1.2.0` is never held back.

Another version merged and not tagged yet stays as it is, and the run says so:

```text
  · docs 1.0.0 is merged too, and not picked: it waits
```

Pick it in a later run to release it.

One run opens one release PR, whatever it moves. Its title names the apps and counts the packages,
`chore(release): web 2.1.0, api 1.4.0, mobile 3.0.0 with 24 packages`. It names three units at most,
then counts the rest, `and 2 more`. Packages that changesets keeps `fixed` together show as their
main one: `kit 1.1.0` stands for `kit-cli` and `@kit/vue` too. Its commit body holds one
`name old -> new` line per unit. The PR body tables what deploys or builds, lists the release-only
packages in one collapsed list and shows each app's notes collapsed. A package's notes stay in its
CHANGELOG.md and the release published with its tag.

## Merge release PRs without a review

Off by default: a person merges each release PR. To let shiplane do it, give the step `autoRelease`,
in `shiplane.config.ts`:

```ts
releasePath: [{ name: "production", autoRelease: true }],
```

In `shiplane.yml`, write `- { name: production, autoRelease: true }` under `releasePath`.

You still type `production` to start. After that, nobody is asked to merge: shiplane merges each
pull request it opens, or finds left open, with the method the repository preselects. With several
required steps, put it on the first one: the release PR opens there.

| When                                                     | It                                                                   |
| -------------------------------------------------------- | -------------------------------------------------------------------- |
| The host allows the merge                                | Merges at once, then tags and ships                                  |
| A required check still runs, or a rule asks for a review | Says why once, and tries again every 15 seconds                      |
| The PR conflicts with `main`                             | Never merges it: [it is out of date](#a-release-pr-goes-out-of-date) |

Only **required** checks are waited for: with no branch rule on `main`, the merge does not wait for
CI. With `approval: "required"`, someone else still approves and merges the PR.

The same option lets a run of the Ship workflow release to that step, so `shiplane doctor` offers to
give `ship.yml` the rights it needs:
[release from GitHub Actions alone](./how-to-release-path.md#release-to-a-step-from-github-actions-alone).

## A mobile build failed and main moved on

Run `pnpm shiplane` again: only what is missing starts again. EAS keeps what it finished.

| The platform                         | Shiplane                    |
| ------------------------------------ | --------------------------- |
| Finished its build, failed to submit | Submits again, nothing else |
| Is still building                    | Leaves it to finish         |
| Failed to build                      | Builds that platform only   |

A retry ships the tag, never `main`. When `main` moved on since, it runs on GitHub Actions. To ship
the new code instead, release it as a new version.

## Force another version

The first required step gives a release its number. Change it there, when you release what is new.

When everything a release moves lands on one version, shiplane asks for it, with the computed
version selected:

```text
◆  Release these to staging as (Esc cancels)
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

## Pick from a long list

Units are always listed by parent folder. With more than 15, a folder can start closed:

```text
◆  What do you want to release, and where?
│  2 of 44 selected · 2 to release
│    ▾ ◼ apps/  2/2 selected · 2 to release, 2 held back
│        ◼ shop → staging
│        ◼ admin → production
│        ◻ blog (starts at preview)
│        ◻ docs (starts at preview)
│  ❯ ▸ ◻ packages/  0/40 selected · 40 first release
│  ↑/↓ move • →/← open or close a folder • space select • a all or none
│  enter ask where, then confirm • esc cancel • → on a selected one changes its step
└
```

- **A folder opens when it holds more than first releases.** One with only first releases or nothing
  to release starts closed. Its row still counts what is selected, and why.
- **Space on a folder** selects all of it, or none when all of it was. `◧` is a folder partly
  selected. Greyed units stay out.
- **Units with something new come first** in their folder, then first releases, then greyed ones.
- **Nothing starts ticked.** To take 40 first releases at once, press space on their folder.

`--yes` and a run without a terminal ask nothing and take everything pending.

## Reach more users of a mobile update

An update can start with some of your users. To go on with it:

```sh
pnpm shiplane ship mobile --channel eas/production
```

It shows the launches and crashes so far, and suggests what to do next: reach more users, stay, or
roll back.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
wires one adapter per port and ships an API on Fly and a site on Cloudflare Pages;
`packages/shiplane-integration/src/__tests__/examples.e2e.test.ts` runs it.
