[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) › **GitHub Actions workflow** ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 📖 Reference: GitHub Actions workflow

On a runner (`GITHUB_ACTIONS=true`) the workflow runs two commands:

```sh
shiplane doctor --ci <units> --channel <destination>
shiplane ship <units> --channel <destination> --yes --no-mascot
```

A log reads plainer without the mascot, whatever `display.mascot` says.

| The run   | On a failure                   | Writes to `GITHUB_STEP_SUMMARY`                                                                      |
| --------- | ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `ship`    | ships the other units, exits 1 | a plan table and a result table (`Prepare`, `Ship`: success, failed or skipped; `Open`: its address) |
| `npm/try` | stops at the first failure     | each unit and version, then its result                                                               |

Each unit gets its own log group.

| Check             | Supported                                                                                                                    | Fails with                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Package manager   | pnpm, npm, yarn, from `packageManager` in package.json, else the lockfile                                                    | `unsupported package manager "bun": pnpm, npm or yarn`, or `no package manager: add packageManager to package.json, or a lockfile` |
| Node version      | the `node-version` input, else `.nvmrc`, `.node-version`, `engines.node`, first found                                        | `no Node version: add .nvmrc or set node-version`                                                                                  |
| Units             | Names from the config; none means every unit                                                                                 | `unknown units [x]: known [a, b]`                                                                                                  |
| Destination       | `<provider>/<step>` for each step of `releasePath`, and `<provider>/try`                                                     | `unknown destination "qa": fly/preview, fly/production`                                                                            |
| Prepare           | `prepare` with `{unit}` and `{dir}`, run before each unit                                                                    | `unknown placeholder {app} in prepare`                                                                                             |
| Deploy tools      | Each picked unit's tools; a missing one runs its Linux install, its folder added to `PATH` and `GITHUB_PATH`                 | `flyctl missing and no install for linux`                                                                                          |
| Secrets           | Each picked unit's: `FLY_API_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, `EXPO_TOKEN`; the flow's `GH_TOKEN` | `api ships with fly: FLY_API_TOKEN missing in "preview"`                                                                           |
| Working directory | The repository root, or the `working-directory` input naming a folder holding `shiplane.config.ts` or `shiplane.yml`         | `no shiplane.config.ts or shiplane.yml in apps/x`                                                                                  |

## Destinations

One name says where a run ships, for apps and packages alike: `<provider>/<step>`, where the step
comes from your [`releasePath`](./reference.md#release-path).

| Destination      | Ships                                                      |
| ---------------- | ---------------------------------------------------------- |
| `fly/staging`    | The Fly apps, at the version the commit is tagged with     |
| `npm/staging`    | The packages, under npm's `staging` tag                    |
| `npm/production` | The released packages, under `latest`                      |
| `npm/try`        | A branch, for a while. See [Try a branch](./how-to-try.md) |

Plain names (`staging`, `latest`) are refused. Each destination is also a GitHub Environment:

- **Its secrets** are that platform's only, and `doctor --ci` checks only those.
- **Its branch rules and reviewers** apply. GitHub fails a job without a deployment of its own, as
  this one, when the environment has custom protection rules.
- **`deployment: false`** in the job keeps one record per ship: shiplane's.

**The last step.** For each app: skip it when that version is there already, else deploy it. For
each package: skip it when npm has it, else publish. With
[staged publishing](../../packages/shiplane-npm/README.md#%EF%B8%8F-staged-publishing-recommended),
it is public once a person approves it on npm. The git tag and the notes do not wait for that.

### A step with `autoRelease`

With `autoRelease: true` on a [step](./reference.md#release-path), a run started on the default
branch that names units releases to it alone. With no unit named, it ships what is tagged, as on any
other step.

| The step                | What the run ships                                              |
| ----------------------- | --------------------------------------------------------------- |
| The first required one  | A new version: it opens and merges the release PR, then tags it |
| A required one after it | The tag that is ready, whatever main holds since                |
| An optional one         | A new test version of what is on main                           |

**A name with its version**, `site@1.2.0`, ships that tag: to pick one, or to go back. It works on
any required step.

A run that makes a version:

| Case                                                             | What the run does                                                |
| ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| The unit has a tag for this step on this commit                  | Ships that tag: a second run makes no second version             |
| Nothing is new, or the step runs this code already               | Says so in one line, and ships the others                        |
| An optional step before it never ran this code                   | Goes past it, and says so: naming the destination is the consent |
| A quest is not met                                               | Stops before any tag                                             |
| An env variable is missing, or a build fails                     | Stops before any tag                                             |
| The run is not on the default branch, or that branch moved since | Stops before any tag: start a new run                            |
| The run may not push tags (`contents: write`)                    | `doctor --ci` stops: run `shiplane doctor` on your machine       |
| A named unit uses a version not released yet                     | Releases it too, and says so                                     |
| A named unit does not ship to this destination                   | `doctor --ci` stops, and lists those that do                     |

A dry run says the version it would make, and tags nothing. Source:
`src/application/autoRelease.ts`.

**At the first required step**, the run opens the release PR of the units it names, merges it, tags
the versions it brought, then ships them. Starting the run is a person's yes. The table above holds,
with these differences:

| Case                                               | What the run does                                        |
| -------------------------------------------------- | -------------------------------------------------------- |
| The release PR is merged, and no tag names it      | Tags the units named, and no other, then ships them      |
| The first version of a unit, which has no such PR  | The same                                                 |
| The version is tagged, but its deploy failed       | Ships that tag                                           |
| No release PR moved the version yet                | Opens one for the units named, merges it, then goes on   |
| A release PR is open already                       | Stops, and names it: merge or close it first             |
| A unit shares a changeset with a named one         | Releases it too, and says so: no changeset is cut        |
| A named unit uses one with changes waiting         | The same                                                 |
| Such a unit ships to another destination           | It waits, its changes still pending, and the run says so |
| Any other unit would move too                      | Stops before any PR: name it too                         |
| The install or the build leaves files uncommitted  | Stops before any PR: they would reach main unread        |
| The host does not allow the merge                  | Tries for 10 minutes, then stops and leaves the PR open  |
| `flow.approval` is `required`                      | Opens no PR: says to merge it, and ships the others      |
| The unit changed on main since its version was set | Ships the tag, from its own code                         |

The checks come first: a quest, the env or the build that stops a run stops it before any PR. A run
started again picks up where the last one stopped, once its PR is merged.

A release started from a machine merges its PR the same way, but waits for the host with no time
limit: [how to](./how-to-release.md#merge-release-prs-without-a-review). In a run, the PR is opened
with the action's `github-token`. With GitHub's own token, it needs **Allow GitHub Actions to create
and approve pull requests** in the repository's settings, and it starts no other workflow: when the
default branch has required checks, pass a GitHub App's token instead.

**At a later step**, the run makes nothing:

| Case                                          | What the run does                                            |
| --------------------------------------------- | ------------------------------------------------------------ |
| The step before runs a version this one lacks | Ships its tag. At the last step, its release notes come out  |
| Nothing is ready                              | Says so, and ends green                                      |
| The step before failed, or never ran it       | Ships nothing: the fix is a new version                      |
| The step has no `autoRelease`                 | Ships what the commit is tagged for, else stops and says why |

When a run finds nothing new to ship, its page shows a **Nothing shipped** warning: it still ends
green. Source: `src/application/releasePrFromRun.ts`, `src/application/releaseToUsers.ts`.

**On npm**, trusted publishing can be limited to one GitHub Environment. If yours is, add each
destination there first.

`only: true` releases the units named alone: what is linked to them waits, its changes still
pending. It still stops when they use a version merged and released nowhere. A `ship.yml` written
before it has no such box: add the `only` input and pass it to the action, as in
[the workflow](./how-to-ci.md).

`dry-run: true` shows what would ship, and records nothing. `doctor --ci` stops at the first problem
and prints this section's link. Source: `src/application/doctorCi.ts`,
`src/application/shipSteps.ts`.

## `ship.yml`

`shiplane setup` writes `.github/workflows/ship.yml` when it is missing, never over one there: a
manual run (`units`, `destination`, `ref`, `only`, `dry-run`) using shiplane's ship action, pinned
to the commit of the installed shiplane's tag:

```yaml
uses: arnaud-zg/js-packages/packages/shiplane/.github/actions/ship@<sha> # shiplane@x.y.z
```

| The installed shiplane                                      | `ship.yml` is pinned to                                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| a release `x.y.z`                                           | the commit of its tag                                                                                 |
| a test version `x.y.z-<branch>.<short sha>`                 | the commit its short sha names, or `no commit <short sha> for shiplane@x.y.z-…: pin ship.yml by hand` |
| a pre-release with no tag (`x.y.z-nightly.n`, `x.y.z-rc.n`) | the commit its npm provenance names, when it comes from `arnaud-zg/js-packages`                       |
| anything else                                               | nothing: `no release tag shiplane@x.y.z: pin ship.yml by hand`                                        |

A `ship.yml` pinned at `arnaud-zg/js-packages/.github/actions/ship@<sha>`, as setup wrote before
shiplane 0.6, still runs that commit; `shiplane doctor` rewrites it to the new path.

A tag holds the `ship.yml` of the day it was cut. So that a ship, or its retry, runs today's
workflow, `shiplane ship --via ci` starts the run on the default branch and passes the tag as `ref`:
`gh workflow run ship.yml --ref main -f units=api -f destination=fly/preview -f ref=api@1.2.0`. It
checks out `ref`, so what deploys is the tag's code, never main's.

Its `destination` input lists every destination of your config. With packages, setup also gives it
the permissions npm needs. For an older `ship.yml`, `shiplane doctor` offers to update the list, its
default and the ref it checks out. The rest of your file stays as it is.

It passes, by name, only the secrets the configured adapters and apps read (their requirements'
`secrets`, the secrets an adapter's jobs pass, such as Fly's `buildSecrets`, and each unit file's
`secrets`, sorted, but `GH_TOKEN`, which the action sets itself). Its `permissions:` are
`contents: read`, `deployments: write`, `actions: read`, plus `issues: write` and
`pull-requests: write` when `features` holds `releaseComments`. An adapter can ask for more, such as
`contents: write` and `pages: write` for GitHub Pages. A step with `autoRelease` makes `contents` a
`write`, to push the tags; on the first required step, `pull-requests` too, to open and merge the
release PR. A site whose [tries are cleaned](./reference.md#tries) makes `pull-requests` a `write`,
to read how a branch ended and post its address. The variables a unit's build reads are in the job's
`env:`, by name.

The action declares the secrets it accepts, and gives them, with `GH_TOKEN`, only to its
`Check everything is ready to ship` and `Ship (a dry run only shows what would ship)` steps' `env:`;
nothing goes to `$GITHUB_ENV`:

| Secret                   | Read by                        |
| ------------------------ | ------------------------------ |
| `FLY_API_TOKEN`          | `flyServerHosting`             |
| `CLOUDFLARE_API_TOKEN`   | `cloudflarePagesStaticHosting` |
| `CLOUDFLARE_ACCOUNT_ID`  | `cloudflarePagesStaticHosting` |
| `EXPO_TOKEN`             | `easMobileDistribution`        |
| `SHIPLANE_PROJECT_TOKEN` | `projectBoard`                 |

A third-party plugin's secret goes in the job's `env:`: every step then sees it.

With ship.yml using shiplane, setup adds the preset
`github>arnaud-zg/js-packages//renovate/shiplane` to `extends` in a JSON Renovate config
(`renovate.json`, `.github/`, `.gitlab/`, `.renovaterc`, `.renovaterc.json`) that lacks it, names
the entry to add for a JSON5 or `package.json` config, and creates none.

`shiplane doctor` checks it on a laptop, not on a runner:

| Found                                                         | Fix offered                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `ship.yml missing`                                            | Write it (yes by default; `--yes` writes it). Not said when `via` is `local` |
| `ship.yml does not ship with shiplane`                        | Replace it (no by default; never with `--yes` or unattended)                 |
| `ship.yml pins shiplane@0.5.2, installed 0.6.0`               | Re-pin: the `uses:` line                                                     |
| `ship.yml passes no EXPO_TOKEN, and apps/expo ships with eas` | Add the missing secrets and `permissions:` (`--yes` adds them)               |
| `ship.yml passes SENTRY_TOKEN, which no adapter needs`        | Stop passing it (no by default; never with `--yes` or unattended)            |

A secret only an app's own scripts read belongs under `secrets:` in its unit file: then it is
needed, and never offered for removal. The secrets check also says
`ship.yml passes every secret (inherit), not only FLY_API_TOKEN`. Its fixes keep the rest of the
file as written.

When a run opens the release PR
([`autoRelease` on the first required step](#a-step-with-autorelease)), doctor also asks GitHub
whether it may. If not, it prints `✗ runs may not open the release PR`, with the box to tick and the
link to its page. It does not ask when `ship.yml` passes its own `github-token`, and a setting you
may not read is a note that stops nothing. Source: `src/application/doctorRunPrs.ts`.

Pinned to the installed version and passing the secrets its adapters read, it prints one
`✓ ship.yml` line. Source: `src/application/callerWorkflow.ts`.

## Setup Node project action

`.github/actions/setup-node-project` is a composite action holding the steps the ship action runs
before it ships:

1. detect the package manager and Node version;
2. set up pnpm, Node or yarn;
3. restore `node_modules`;
4. install.

`actions/cache` saves `node_modules` in its post step, after a miss and only when the job succeeded.
It fails on the same checks but needs no `shiplane.config.ts`, so any Node repository can use it. It
checks nothing out and reads no secret. Pin it like the workflow, to a release commit:

```yaml
uses: arnaud-zg/js-packages/.github/actions/setup-node-project@<sha> # shiplane@x.y.z
```

| Input               | Default | Meaning                                                                                    |
| ------------------- | ------- | ------------------------------------------------------------------------------------------ |
| `node-version`      | `""`    | Last resort: a Node version, when there is no `.nvmrc`, `.node-version`, or `engines.node` |
| `install-command`   | `""`    | Last resort: the install command; skips the `node_modules` cache                           |
| `working-directory` | `.`     | Last resort: the folder holding `package.json`                                             |

| Output            | Value                                                                             |
| ----------------- | --------------------------------------------------------------------------------- |
| `package-manager` | `pnpm`, `npm` or `yarn`                                                           |
| `exec`            | The prefix that runs an installed binary: `pnpm exec`, `npx --no-install`, `yarn` |
| `cache-hit`       | `true` when `node_modules` came from the cache, and the install was skipped       |

The workflow keeps its own copy of these steps, since a reusable workflow cannot use an action from
its own commit; a test fails when the two differ. Source:
`.github/actions/setup-node-project/action.yml`. The Renovate preset updates its pin too.

## Example

[`examples/shiplane.yml`](../../packages/shiplane/examples/shiplane.yml) sets
`ciPipeline: github-actions` for a repository of five modules;
`packages/shiplane-integration/src/__tests__/yamlParity.e2e.test.ts` checks it against the
TypeScript config.
