[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) · [📖 Reference](./reference.md) › **GitHub Actions workflow** ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 📖 Reference: GitHub Actions workflow

On a runner (`GITHUB_ACTIONS=true`) the workflow runs two commands:

```sh
shiplane doctor --ci <units> --channel <env>
shiplane ship <units> --channel <env> --yes --no-mascot
```

A log reads plainer without the mascot, whatever `display.mascot` says.

| The run      | On a failure                   | Writes to `GITHUB_STEP_SUMMARY`                                                 |
| ------------ | ------------------------------ | ------------------------------------------------------------------------------- |
| `ship`       | ships the other units, exits 1 | a plan table and a result table (`Prepare`, `Ship`: success, failed or skipped) |
| test release | stops at the first failure     | each package and version, then its result; a dry run the plan only              |

Each unit gets its own log group.

| Check             | Supported                                                                                                                    | Fails with                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Package manager   | pnpm, npm, yarn, from `packageManager` in package.json, else the lockfile                                                    | `unsupported package manager "bun": pnpm, npm or yarn`, or `no package manager: add packageManager to package.json, or a lockfile` |
| Node version      | the `node-version` input, else `.nvmrc`, `.node-version`, `engines.node`, first found                                        | `no Node version: add .nvmrc or set node-version`                                                                                  |
| Units             | Names from the config; none means every unit                                                                                 | `unknown units [x]: known [a, b]`                                                                                                  |
| Destination       | Each app platform's destinations, and the plain environments of `deployApps.promote`; with packages, also their channels     | `unknown environment "qa": preview, production`                                                                                    |
| Prepare           | `prepare` with `{unit}` and `{dir}`, run before each unit                                                                    | `unknown placeholder {app} in prepare`                                                                                             |
| Deploy tools      | Each picked unit's tools; a missing one runs its Linux install, its folder added to `PATH` and `GITHUB_PATH`                 | `flyctl missing and no install for linux`                                                                                          |
| Secrets           | Each picked unit's: `FLY_API_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, `EXPO_TOKEN`; the flow's `GH_TOKEN` | `api ships with fly: FLY_API_TOKEN missing in "preview"`                                                                           |
| Working directory | The repository root, or the `working-directory` input naming a folder holding `shiplane.config.ts` or `shiplane.yml`         | `no shiplane.config.ts or shiplane.yml in apps/x`                                                                                  |

## On a release path

With [`releasePath`](./reference.md#release-path), one name says where a run ships, for apps and
packages alike: `<provider>/<step>`.

| Destination      | Ships                                                       |
| ---------------- | ----------------------------------------------------------- |
| `fly/staging`    | The Fly apps, at the test version the commit is tagged with |
| `npm/staging`    | The packages, under npm's `staging` tag                     |
| `npm/production` | The released packages, under `latest`                       |
| `npm/try`        | A branch, for a while. See [Try a branch](./how-to-try.md)  |

Each one is also a GitHub Environment, which holds that platform's secrets and branch rules. Plain
names (`staging`, `latest`) are refused.

`pnpm shiplane setup` writes `ship.yml` with these destinations. For an older `ship.yml`,
`pnpm shiplane doctor` offers to update the list, its default and the ref it checks out. The rest of
your file stays as it is.

On npm, trusted publishing can be limited to one GitHub Environment. If yours is, add the new names
there first.

The sections below are for a config without `releasePath`.

## Channels and npm tags

A channel is the npm tag it publishes under:

| Channel               | Installed with                    | Starts with                               |
| --------------------- | --------------------------------- | ----------------------------------------- |
| `nightly`             | `npm i <pkg>@nightly`             | `shiplane test-release nightly`           |
| `alpha`, `beta`, `rc` | `npm i <pkg>@beta`                | `shiplane test-release beta`              |
| a word of your own    | `npm i <pkg>@canary`              | `shiplane test-release canary`            |
| `snapshot`            | the exact version, no tag is kept | `shiplane test-release snapshot`          |
| **`latest`**          | `npm i <pkg>`                     | `shiplane`, once its release PR is merged |

`latest` is the real release, never a test release's. A package whose unit file sets its own
[`tag`](../../packages/shiplane-npm/README.md#-unit-file-keys) publishes under that one instead.

## What each destination does

Three words name where a ship goes, each for one thing only:

| Word            | Is                                                          | Such as                         |
| --------------- | ----------------------------------------------------------- | ------------------------------- |
| **environment** | a stage apps go through, named in `deployApps.promote`      | `preview`, `production`         |
| **destination** | one platform in one environment: `<provider>/<environment>` | `fly/preview`, `eas/production` |
| **channel**     | where npm packages publish                                  | `latest`, `nightly`, `beta`     |

A ship goes to a destination or a channel. A destination is also the name of the GitHub Environment
its run takes, so that one platform's secrets and branch rules apply. A plain environment
(`production`) still ships every app, for a `ship.yml` written before destinations.

`shiplane ship --channel <name>`, or the same name in `ship.yml`:

|               | An environment                                   | `latest`                           | A test channel                         |
| ------------- | ------------------------------------------------ | ---------------------------------- | -------------------------------------- |
| Ships         | tagged apps, and packages released with them     | packages whose version is released | packages with pending changesets       |
| Version       | the tag's                                        | the one the release PR wrote       | the next one, plus `-<channel>.<n>`    |
| Needs first   | the version on the environment before            | the release PR merged              | a pending changeset                    |
| Writes to git | nothing                                          | the tags and the release notes     | nothing                                |
| Asks          | where users are: its name typed, `--yes` refused | to tag, then to publish            | which packages, and CI or this machine |
| Already there | skipped                                          | skipped, or only the npm tag moves | takes the next number                  |
| Stops when    | not on the environment before yet                | `main` moved past the tag          | uncommitted changes                    |

**An environment.** For each tagged app: skip it if that version is already deployed there, refuse
it if the environment before does not run it, run `prepare`, deploy, then record the deploy.
`shiplane promote` is the same on the next environment, after showing how the one before runs.

**`latest`.** Tags each released version on the commit that brought it and publishes its notes, then
for each package: skip it if npm has it under the tag, move the tag if npm has the version, else
publish. With
[staged publishing](../../packages/shiplane-npm/README.md#%EF%B8%8F-staged-publishing-recommended)
it is uploaded, and public once a person approves it on npm. The git tags and notes do not wait for
that.

**A test channel.** Takes the next free number, writes it to `package.json`, builds, publishes under
the channel's tag, puts `package.json` back even when it fails, and comments on the branch's pull
request. `snapshot` uses the branch and commit instead of a number, under the branch's tag; with
`deployApps.onBranch` it also
[deploys the branch's apps](./how-to-test-versions.md#deploy-a-branch).

**Packages**: a channel publishes them, `latest` the released ones, any other as
`shiplane test-release <name> <units>`. The caller lists the names as choices and allows
`contents: write` and `id-token: write`. `ref` is then ignored: the run publishes the ref it is on,
so the channel's branch rule holds. `dry-run: true` shows what would ship and records no deployment.

**Apps**: one run per destination (`fly/production`). The job takes the GitHub Environment of that
name, with `deployment: false`, so:

- `doctor --ci` checks only that platform's units and secrets;
- its branch rules apply;
- shiplane alone records each deploy, under the same destination.

A plain environment (`production`) still ships every app, for a `ship.yml` written before. GitHub
fails such a job when the environment has custom deployment protection rules; required reviewers and
branch rules still apply. A `ship.yml` written before with `deployment: ${{ !inputs.dry-run }}` also
lets GitHub record each run under the plain name: set `deployment: false` there to keep one record
per ship.

`doctor --ci` stops at the first problem and prints this section's link. Source:
`src/application/doctorCi.ts`, `src/application/shipSteps.ts`.

## `ship.yml`

`shiplane setup` writes `.github/workflows/ship.yml` when it is missing, never over one there: a
manual run (`units`, `environment`, `ref`) using shiplane's ship action, pinned to the commit of the
installed shiplane's tag:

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

Its `destination` input lists where the repository ships: each app platform's destinations
(`<provider>/<environment>`), then packages' `channels`, as the config says. Writing one that lists
a channel, setup also gives it the permissions npm needs and a `dry-run` input. With neither key
set, doctor leaves an existing list as it is.

It passes, by name, only the secrets the configured adapters and apps read (their requirements'
`secrets`, the secrets an adapter's jobs pass, such as Fly's `buildSecrets`, and each unit file's
`secrets`, sorted, but `GH_TOKEN`, which the action sets itself). Its `permissions:` are
`contents: read`, `deployments: write`, `actions: read`, plus `issues: write` and
`pull-requests: write` when `features` holds `releaseComments`. An adapter can ask for more, such as
`contents: write` and `pages: write` for GitHub Pages. The variables a unit's build reads are in the
job's `env:`, by name.

The action declares the secrets it accepts, and gives them, with `GH_TOKEN`, only to its
`Check what ships` and `Ship` steps' `env:`; nothing goes to `$GITHUB_ENV`:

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
