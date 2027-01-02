[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ CI** · [📖 Reference](./reference.md) · [🔌 Plugins](./plugins.md) ·
[💡 Explanation](./explanation.md)

# 🛠️ How-to: ci

Ship from GitHub Actions, from this machine, or from a script. Every option named here is in the
[Reference](./reference.md).

- [Choose GitHub Actions or this machine](#choose-github-actions-or-this-machine)
- [Watch the run until it ends](#watch-the-run-until-it-ends)
- [Ship from GitHub Actions](#ship-from-github-actions)
- [Set up any Node project in your workflow](#set-up-any-node-project-in-your-workflow)
- [Ship with no laptop](#ship-with-no-laptop)
- [Use it from a script](#use-it-from-a-script)

## Choose GitHub Actions or this machine

```sh
pnpm shiplane --via ci         # or --via local
```

`ci` is the flow's CI pipeline, GitHub Actions by default; `--via github` means the same. Without
`--via`, it asks per app, and once for all the packages it publishes, and shows this month's CI
minutes. If gh may not read them, it warns, links to the numbers and shows the command that grants
the right; you can ship anyway.

On GitHub Actions, only private repositories use your plan's minutes: standard runners are free in
public ones, so shiplane leaves those runs out. It counts in standard Linux minutes, so a macOS
minute, which costs about ten times more, counts for about ten. In a public repository it says
`free on standard runners` instead of the minutes; larger runners are billed there too.

| You want                | Do                                                        |
| ----------------------- | --------------------------------------------------------- |
| to stop being asked     | set `via: "ci"` or `via: "local"` in `shiplane.config.ts` |
| another way for one run | pass `--via`: it wins over the config                     |

An app only one way can ship is not asked, and it says why. Through GitHub Actions each run goes on
a release tag, so a merge to `main` while it waits cannot change what ships; see
[Explanation](./explanation.md#ci-and-your-laptop-run-the-same-jobs).

Once `main` moved past a tag, this machine is still offered:

```
◆  How should api@0.3.1 ship to preview?
│  ● GitHub Actions   runs on GitHub Actions from its tag, about 13 of 1,840 minutes left
│  ○ This machine     main moved past it: runs in a fresh checkout of api@0.3.1, no GitHub Actions minutes
```

Picked, or with `--via local`, it checks the tag out in a folder of its own, installs it with the
frozen lockfile, runs the app's commands there and removes the folder, even after a failure. Your
checkout and what is uncommitted in it are left alone. Without a terminal and without `--via local`,
a tag `main` moved past ships through your CI pipeline, as before. A mobile app on EAS keeps its own
rule: once `main` moved past its tag, it ships through your CI pipeline.

## Watch the run until it ends

```sh
pnpm shiplane --via ci --watch     # or --no-watch
```

Once a ship, a promote or a try starts runs on your CI pipeline, shiplane follows them all at once
in your terminal, nothing asked. Each run gets a row from the moment it is dispatched: its tags (a
link to the run's page), the steps it ended of all, the step going now, and its time:

```
  Following 3 runs on GitHub Actions
  ↑↓ pick   d steps   o open   c cancel   q leave them running

› ◐ api@0.3.1      3/5  ship › Deploy  2m14s
      ship  ✓ Checkout   ✓ Install   ◐ Deploy   · Record
  ✓ admin@0.4.0    5/5  succeeded  1m48s
  ✗ landing@0.2.2  2/5  failed at build › pnpm build  0m52s
```

↑ and ↓ pick a run, d shows or hides its steps, o opens its page, and c cancels it once you say so:
where users are, by typing the environment's name, as before a ship. A cancelled run fails the ship.
Each run is said in your terminal as it ends, with its time and page; a run that fails fails the
ship, and the last 20 lines of its failed step's log show under it. GitHub serves a job's log once
that job ended: for a live one, open its page.

```
✓ admin@0.4.0 succeeded  1m48s  https://github.com/…/runs/102
✗ landing@0.2.2 failed at build › pnpm build  0m52s  https://github.com/…/runs/103
    │ src/main.ts:3:1  Cannot find module '@/lib/env'
    │ ELIFECYCLE  Command failed with exit code 1.
```

Press q, Enter or Ctrl-C to stop following and get your shell back: each run still going goes on,
and its page and `gh run watch <id>` are printed to follow it later. Whether runs are followed is
decided in this order; the first that says wins:

| Case                                | What happens                                         |
| ----------------------------------- | ---------------------------------------------------- |
| `--watch`                           | Follows every run it started                         |
| `--no-watch`                        | Follows none. Prints `gh run list --limit 5`         |
| `watch: true` in the config         | As `--watch`, on every ship                          |
| `watch: false` in the config        | As `--no-watch`, on every ship                       |
| None of them, in a terminal         | Follows every run it started, q to stop              |
| None of them, with `--yes`          | Follows every run, so a script's exit code is theirs |
| None of them, without a terminal    | Follows none. Prints `gh run list --limit 5`         |
| On a runner (inside GitHub Actions) | Never follows: the runner ships itself               |

Set it once in `shiplane.config.ts` (or `shiplane.yml`) to never follow, or to follow without a
terminal:

```ts
export default defineRelease({
  // ...
  watch: true, // follow every run a ship starts; false: never, print the command instead
});
```

When GitHub has not shown the run after about ten seconds, it says so and prints the command to list
the latest runs. Ctrl+C stops following; the run keeps going on GitHub.

## Ship from GitHub Actions

```sh
pnpm shiplane setup      # writes .github/workflows/ship.yml
pnpm shiplane doctor     # checks it, offers each fix
```

`ship.yml` is one job using shiplane's action. You write no step: it checks out the repo, detects
the package manager and Node version, installs, installs the deploy tools your units need, then runs
`shiplane ship`, the same command as your laptop. It passes, by name, only the secrets your
configured adapters read, and only the check and ship steps see them.

```yaml
# .github/workflows/ship.yml, as setup writes it
# Ships with shiplane: `pnpm shiplane --via ci`, or Run workflow here.
# Written by `shiplane setup`; `shiplane doctor` keeps the pin current.
name: Ship
run-name: Ship to ${{ inputs.destination }}${{ inputs.dry-run && ' (dry run)' || '' }}

on:
  workflow_dispatch:
    inputs:
      units:
        description: "Units to ship, space separated (empty: every unit not there yet)"
        type: string
        default: ""
      destination:
        description: "Where it ships: <provider>/<step>, or <provider>/try for a branch"
        type: choice
        options: [cloudflare-pages/preview, cloudflare-pages/production, cloudflare-pages/try]
        default: cloudflare-pages/preview
      ref:
        description:
          "Leave empty: shiplane fills in the tag to ship. By hand, only to ship an older tag again"
        type: string
        default: ""
      only:
        type: boolean
        default: false
      dry-run:
        type: boolean
        default: false

permissions:
  contents: read
  deployments: write
  actions: read

jobs:
  ship:
    runs-on: ubuntu-26.04
    environment: # the GitHub Environment named after the destination
      name: ${{ inputs.destination }}
      deployment: false # shiplane records each deploy; GitHub records none
    steps:
      - name: Download the repository at ${{ inputs.ref || github.ref_name }}
        uses: actions/checkout@v5
        with:
          ref: ${{ inputs.ref }} # the tag, with its history
          fetch-depth: 0
      - name:
          ${{ inputs.dry-run && 'Only show what would ship' || 'Check, then ship' }} to ${{
          inputs.destination }}
        uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@<commit> # shiplane@<version>
        with:
          units: ${{ inputs.units }}
          destination: ${{ inputs.destination }}
          only: ${{ inputs.only }}
          dry-run: ${{ inputs.dry-run }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

That one ships apps on Cloudflare Pages only. With apps on EAS, Fly and Cloudflare Pages, and
`releaseComments` in `features`, setup writes four secrets, and lets the run comment:

```yaml
permissions:
  contents: read
  deployments: write
  actions: read
  issues: write
  pull-requests: write

jobs:
  ship:
    steps:
      - name:
          ${{ inputs.dry-run && 'Only show what would ship' || 'Check, then ship' }} to ${{
          inputs.destination }}
        uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@<commit> # shiplane@<version>
        with:
          # units, destination and dry-run as above
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
          FLY_API_TOKEN: ${{ secrets.FLY_API_TOKEN }}
```

With no adapter that reads a secret, it passes none.

1. **Create one GitHub Environment per choice** (Settings › Environments): one per destination, such
   as `fly/preview`, `fly/production`, `npm/production` and `npm/try`. On npmjs.com, trust
   `ship.yml` for each package (Settings › Trusted publishing): no npm secret, and no one-time code.
   It is the only npm sign-in GitHub Actions supports: a job without `id-token: write`, or with an
   npm token alone, stops at `shiplane doctor --ci`, before anything is published:
   [the command, and the error without it](../../packages/shiplane-npm/README.md#-npm-does-not-trust-the-workflow).
2. **Add each platform's secrets to its own destinations**, by the name in
   [the sign-ins table](./how-to-hosts.md#set-up-the-sign-ins): `FLY_API_TOKEN` in `fly/…`,
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `cloudflare-pages/…`, `EXPO_TOKEN` in
   `eas/…`. Each platform's run sees only its own. Setup passes the ones your adapters read; after
   adding an adapter, `pnpm shiplane doctor` offers to add its secret there.
3. **Ship:** `pnpm shiplane --via ci`, or Run workflow in the Actions tab.

A unit that fails never stops the next one. The run page lists what ships before, and how each unit
went after, with the address of each app that is out; the run fails when one did. When a run stops,
the page says why and what to do next, so you never have to open the log:

```text
Nothing shipped
site@1.3.0 never ran on staging, and it is required first.
Next: pnpm shiplane status
```

**Build before shipping.** Set `prepare` in `shiplane.config.ts`. It runs before each unit ships,
from the repo root, on your laptop and on the runner alike: `{unit}` is the unit's name, `{dir}` its
folder.

```ts
export default defineRelease({ prepare: "pnpm turbo run build typecheck --filter=./{dir}" });
```

Without `prepare`, a package about to publish, from this machine or the runner,
[builds only if needed](./reference.md#build-before-publishing).

**Push as an app, not as Actions.** A push with the default token never starts another workflow. Add
a step with `actions/create-github-app-token` before the action and give it the token:
`github-token`.

**Keep the pin current.** The workflow is pinned to the commit of a shiplane release, never a moving
tag. After upgrading `shiplane`, `pnpm shiplane doctor` offers to re-pin it. If your repository uses
Renovate, add the preset shiplane publishes for it, and Renovate opens a PR that moves the commit
and the `# shiplane@x.y.z` comment together:

```json
{ "extends": ["github>arnaud-zg/js-packages//renovate/shiplane"] }
```

`shiplane setup` adds it to `renovate.json`, `.github/renovate.json` or `.renovaterc(.json)` when
you have one, prints the line for a JSON5 or `package.json` config, and never creates a Renovate
config. Renovate alone cannot do it: it reads only `prefix-1.2.3` or `prefix/1.2.3` tags, and
shiplane's are `shiplane@1.2.3`. Dependabot reads neither, so rely on `shiplane doctor`.

**Not supported, or a repo that differs.** The first step checks everything and fails before
anything ships, with what to change: see [GitHub Actions workflow](./reference-ci.md). Only as a
last resort, pass `node-version`, `install-command` or `working-directory` under `with:`.

## Set up any Node project in your workflow

```yaml
steps:
  - uses: actions/checkout@v5
  - uses: arnaud-zg/js-packages/.github/actions/setup-node-project@<commit> # shiplane@<version>
    id: setup
    # Only as a last resort: with: { node-version, install-command, working-directory }
  - run: ${{ steps.setup.outputs.exec }} shiplane status
```

It runs in your own job the same setup steps as shiplane's ship workflow: it detects the package
manager and Node version, sets them up and installs, reusing `node_modules` from the same lockfile
and Node. Check out first; pin it like the workflow, to the commit of a shiplane release. Its inputs
and outputs: [Setup Node project action](./reference-ci.md#setup-node-project-action).

## Ship with no laptop

Run the **Ship** workflow from the Actions tab, with the units and the destination, on the tag to
ship. It ships as soon as you start it.

To make the version's tag there too, give its step
[`autoRelease`](./how-to-release-path.md#release-to-a-step-from-github-actions-alone).

## Use it from a script

```sh
pnpm -s shiplane status --json
```

Without a terminal every question answers no: pass `--yes` (refused where users are) and `--via`.
`--yes` also follows the runs a ship starts until they end, so the script's exit code is theirs: add
`--no-watch` (or set `watch: false`) to return as soon as they are started.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
wires one adapter per port and ships an API on Fly and a site on Cloudflare Pages;
`packages/shiplane-integration/src/__tests__/examples.e2e.test.ts` runs it.
