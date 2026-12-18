[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) · [🔌 Plugins](./plugins.md) · **💡
Explanation**

# 💡 Explanation

You release an API, a site, a mobile app and npm packages the same way: ship what is new, then
promote it until your users have it. Nobody has to remember what changed, what was tested or what
goes first. Shiplane works that out from git, your changesets and the record of every ship.

Underneath, the core holds the release steps and plugins hold the hosts, so adding a host never
touches the core.

## One path, for apps and packages

A release goes through the steps you list, in order, and the last one is where your users are. There
is one list, because testing a package under an npm tag and testing an app on staging are the same
move: someone tries it before everyone gets it.

**Before the last step, what ships is a test version**, such as `1.3.0-staging.0`. A fix gives
`1.3.0-staging.1`. Your changesets stay pending, so nothing is announced yet and the next version
can still change.

**The last step makes it a release.** It opens the release PR, uses the changesets and ships
`1.3.0`. Npm cannot rename a version, so this one is built again: from the tested code, where only
version files and changelogs differ.

A branch stays outside the path. `shiplane try` ships it for a while, and it can never be promoted.

Why one list, and what it replaced: [ADR-003](./decisions/ADR-003-one-release-path.md).

## A ship triggers each deploy and returns

A deploy finishes on its own platform, in minutes nobody can act on. So shiplane starts it and
returns; `shiplane status` reads the outcome later, from any machine. It waits only for what is a
decision, such as your merge, or what it must confirm before recording it, such as a Fly rollout.

```mermaid
sequenceDiagram
    participant You
    participant shiplane
    participant Host as Fly, EAS, Pages, npm
    You->>shiplane: shiplane
    shiplane->>Host: start each deploy
    shiplane-->>You: Triggered
    Host-->>Host: builds, rolls out
    You->>shiplane: shiplane status
    shiplane->>Host: what runs where?
```

## The core holds the release, plugins hold the hosts

The core knows what changed, versions, tags, order and safety. Each host is a plugin filling a port,
so a repository installs only what it ships with, and a new host is a new package, not a new CLI.
One plugin per provider, not per port: GitHub's code host, Actions and comments share one sign-in.
The shell adapter stays built in, the fallback for any host.

## The order of `modules` is the release order

Versions, tags, deploys and comments follow it, so `--dry-run` shows a reorder before anything
ships. An app reading another's url comes after it, and loading says so when it does not.

## Changesets decide what ships

A diff says something changed; a changeset says whether it is a fix or a feature, and what to tell
users. So it drives the version and the changelog, and a change with none stays unreleased.

Core only knows the versioning port, so where changesets come from is the adapter's choice:
`commitsVersioning()` writes them from Conventional Commits and hands them to changesets, with
nothing in core reading a commit to release it.

A changeset is written before anyone sees the whole release, so whoever releases has the last word:
the computed version is selected, and picking another takes a typed line. It is typed, not picked
from a list, because a list only repeats what the number says, major means breaking, while users
need to know what broke. Going up adds a changeset, so the changes keep the sections they were
written for. Going down caps every line, since a single minor left in a fixed group would hold the
whole group up.

## Picking a package can ship an app

Changesets bumps every workspace package that uses one it moves. When the one that moves is a unit
you picked, shiplane leaves those using it behind: they keep their version, with the version of it
already released, until you pick them. Shipping them would publish their own waiting changes with no
changelog. Only a unit fixed to a picked one, or used by one, still goes with it.

An internal package has no release to stay on. An app that uses one that moves ships, even unpicked:
a version tagged but never deployed would name code nobody runs. So the first question says beside a
package which deployed apps use it, and an app that goes along says why and asks how it ships (a new
build or an update) before the summary, which the person then confirms or cancels as a whole.

## A plugin or an internal tool deploys nowhere

They are only tagged, with the last step, when their release PR merges.

## What runs where is read from the platform

Shiplane records every ship as a GitHub deployment, from a laptop and from GitHub Actions alike. So
every machine knows what each step runs, without a local file. A git tag says the same thing from
the other side: this version exists, at this commit. If one is deleted by hand, the other still
names the version.

**Each record is filed under one name, its destination**: `<provider>/<step>`, such as
`fly/production` or `npm/staging`. That is also the GitHub Environment each platform's run takes. A
ship through CI starts one run per destination, so Fly's run reads only `fly/production`'s secrets
and branch rules.

**No ship without its record.** shiplane saves it before anything runs, or before it starts a run on
GitHub Actions. When GitHub refuses it, nothing ships. When GitHub cannot be read, nothing ships
either: what runs where would be a guess.

**A ship starts, and the next run checks it.** You never have to wait: run shiplane again, and it
looks at each ship still in progress.

| It finds                 | It does                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The ship went out        | Marks it succeeded and goes on                                                                                                                                                             |
| Its run is still going   | Says so, and starts no second ship                                                                                                                                                         |
| Its run failed           | Marks it failed and offers the same version again                                                                                                                                          |
| It waits for an approval | Says what to approve and since when, such as a staged version on npm, and ships nothing over it. A wait of more than a week gets a yellow `!`                                              |
| The approval was refused | When the platform is sure it no longer holds the upload, marks it failed with the reason `Refused on <platform>` and offers the same version again. When the platform cannot say, asks you |
| Nothing can tell         | Asks you. With nobody to ask, it stops                                                                                                                                                     |

`shiplane status` and `shiplane doctor` do the same without a question: they close what is sure, a
success or a failure, on every step of the release path, and leave the rest as it is. Either one
turns a deployment green once its version is out. They differ in what they show:

|                     | `shiplane status`                                    | `shiplane doctor`                                                                |
| ------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| Closes what is sure | Yes, on every step                                   | Yes, on every step                                                               |
| Shows               | Where each unit now stands, and what to run next     | Each record still in progress under Records: how long it waited, and what to run |
| Also checks         | Nothing                                              | The config, tools, sign-ins and `ship.yml`                                       |
| Asks                | Never                                                | Only to offer a fix                                                              |
| Run it              | To see where things stand, such as after an approval | When something looks stuck or wrong                                              |

With `watch: true`, a ship at a terminal waits up to ten minutes for the approval it asked for, from
this machine or from the CI run it started, and closes the record itself. Nothing runs on a
schedule: whichever command runs next settles the records. Why:
[ADR-004](./decisions/ADR-004-records-settled-by-every-command.md).

## A mobile app takes an update unless its native layer changed

An over-the-air update only reaches binaries built from the same native layer and version.

```mermaid
flowchart TD
    A["Compare this commit with the newest store build"] --> B{"Native fingerprint or version changed?"}
    B -->|"yes"| C["Store build"]
    B -->|"no"| D{"Built from this commit already?"}
    D -->|"yes"| E["Nothing to ship"]
    D -->|"no"| F["Over-the-air update"]
```

One update reaches both platforms, so the stricter verdict wins. A new binary needs a new version,
so the release PR moves it. A test build already says `3.1.0`: stores refuse `3.1.0-preview.0`.

## CI and your laptop run the same jobs

Through GitHub Actions, shiplane starts one workflow, `ship.yml`, which runs `shiplane ship` on the
runner. Same jobs, same unit files: a url changed once reaches both paths.

Each run goes on a release tag, never on `main`, even when the tag is main's last commit. A runner
checks out its ref when the job starts, not when it is dispatched: a run queued behind another one
on `main` would ship whatever was merged in between. Units tagged on the same commit still share one
run, on the first one's tag, and the Actions run and its deploy record show that tag. Only a job
that ships `main` on purpose, like an Expo production update, runs on `main`.

That workflow is yours, but its steps are not: `shiplane setup` writes a `ship.yml` that only calls
`uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@<sha>`, an action published from
shiplane's own folder. Every repository then runs the same steps, and a fix to them reaches all of
them with an upgrade. The call is pinned to the commit of a shiplane release, not to a tag or a
branch: a commit cannot move, so nothing changes what runs on your secrets until you re-pin, and
`shiplane doctor` offers that after each upgrade.

## It always asks, and never suggests by selecting

`shiplane` reads what each step runs before it asks anything. A step that already runs this code is
hidden. One a required step still blocks is greyed out, with why and how to get there. What is left
is a real choice: it decides who gets the version. So shiplane asks even when one step is left, and
none starts selected. A note beside a step says where this version, or your last release, went. With
nobody to ask, it stops until `--to` names the step.

`shiplane promote` is a shortcut to the same list, cut down to what is ready for your users.

Two things never depend on your pick: a required step is never skipped, and users only get code the
step before ran. The full list is in [Release path](reference.md#release-path).

## Where users are makes you type its name

It reaches every user, so it cannot start by reflex or by `--yes`.

## Fakes keep the tests honest

Every port has a Fake and a contract suite. The suite runs on the Fake and on each real adapter, so
a test passing on Fakes says something true about the real hosts.

## One engine, in TypeScript

A run waits on git, the code host, the registry and the deploys; shiplane's own work is about a
tenth of a second of it. So the engine stays in one language and speed work goes to fewer tool
calls. Why, with the timing: [ADR-001](./decisions/ADR-001-one-typescript-engine.md). Every
decision: [🧭 Decisions](./decisions/README.md).

## YAML and TS hold the same release

`shiplane.yml` names each adapter, module and feature from the plugins' catalogs;
`shiplane.config.ts` imports them. Both become the same declaration, checked the same way, so a team
picks the form it can write. Why: [ADR-002](./decisions/ADR-002-yaml-beside-ts.md).
