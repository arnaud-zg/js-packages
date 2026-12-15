[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) · **📖 Reference** · [🔌 Plugins](./plugins.md) ·
[💡 Explanation](./explanation.md)

# 📖 Reference

[Commands](#commands) · [Flags](#flags) · [Exit codes](#exit-codes) ·
[`shiplane.config.ts`](#shiplaneconfigts) · [`shiplane.unit.yml`](#shiplaneunityml) ·
[Modules](#modules) · [Safety](#safety) · [Mascot and `status --json`](./reference-output.md) ·
[`shiplane.yml`](./reference-yaml.md) · [GitHub Actions workflow](./reference-ci.md)

## Commands

| Command                                     | Does                                                                                                                                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shiplane`                                  | The next release step: release PR, merge, tags, ship                                                                                                                                                       |
| `shiplane test-release [channel] [unit...]` | Publish what the pending changesets release, npm only, as a snapshot or on a channel; `--dry-run` (alias `branch`)                                                                                         |
| `shiplane prune-snapshots`                  | Remove the npm tags of snapshots published 30 days ago or more; `--older-than <days>` (7+), `--otp`, `--dry-run`, `--yes` ([how-to](./how-to-test-versions.md#clean-up-old-snapshots))                     |
| `shiplane promote`                          | The next environment, from what the one before runs                                                                                                                                                        |
| `shiplane status`                           | Where every unit stands, and what to run next. Reads only                                                                                                                                                  |
| `shiplane plan`                             | Deprecated: it still runs; use `ship --dry-run` instead                                                                                                                                                    |
| `shiplane version`                          | Open the release PR for what is pending                                                                                                                                                                    |
| `shiplane tag`                              | Tag merged versions, publish their notes                                                                                                                                                                   |
| `shiplane ship [unit...]`                   | Trigger each tagged unit's deploy, then return; `--channel latest`: tag the released packages and publish them                                                                                             |
| `shiplane setup`                            | Find what ships, write the config and unit files, rehearse a release; `--format yaml` writes `shiplane.yml`                                                                                                |
| `shiplane init`, `add`                      | Deprecated: they still run; use `setup` instead                                                                                                                                                            |
| `shiplane remove <unit>`                    | Stop shipping a unit; it stays versioned                                                                                                                                                                   |
| `shiplane doctor`                           | Check the config, tools, sign-ins and [`ship.yml`](./reference-ci.md#shipyml), offer each fix                                                                                                              |
| `shiplane doctor --ci [unit...]`            | On a runner: units, `--channel`, tools, secrets. Stops at the first problem ([workflow](./reference-ci.md))                                                                                                |
| `shiplane plugins`                          | The flow, the modules in release order with their apps, the features                                                                                                                                       |
| `shiplane docs <name>`                      | Every key a module's or an adapter's unit files take                                                                                                                                                       |
| `shiplane migrate`                          | Write `shiplane.yml` from `shiplane.config.ts` and remove the TS config once both release the same; what YAML cannot hold is listed, nothing written ([how-to](./how-to-yaml.md#move-a-ts-config-to-yaml)) |
| `shiplane schema`                           | Write the editor schema of `shiplane.yml`: the plugins installed and your own adapters ([how-to](./how-to-yaml.md#get-autocomplete-in-your-editor))                                                        |
| `shiplane adapter new <name>`               | Scaffold a server hosting adapter, its contract test, its module                                                                                                                                           |

Source: `src/cli/main.ts`. Here, `pnpm shiplane` builds the CLI first when its sources changed.

`shiplane help` shows the ones run day to day: `shiplane`, `promote`, `branch`, `status`, `setup`,
`doctor` and `docs`. `shiplane help all` shows every command and flag.

## Flags

| Flag                      | Means                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `--channel <environment>` | The environment worked on (the first by default)                                                                |
| `--to <step>`             | `shiplane`, `promote`: the step of `releasePath` to ship to ([rules](#release-path))                            |
| `--via ci\|local`         | Ship through the CI pipeline or this machine, without asking                                                    |
| `--watch`, `--no-watch`   | Follow the CI runs a ship starts until they end, or never ([cases](./how-to-ci.md#watch-the-run-until-it-ends)) |
| `--yes`, `-y`             | Yes to every question, at the computed version. Refused where users are                                         |
| `--json`                  | `status` and `plugins` print JSON                                                                               |
| `--blank`                 | Deprecated: `init` writes commented templates, not guesses                                                      |
| `--verbose`, `--mascot`   | On by default; `--no-` turns off. Defaults: `display` in config                                                 |
| `--dry-run`               | `shiplane`, `ship`, `promote`: every command it would run, run none                                             |
| `--environments a,b`      | `setup`: the environments apps go through, in order, where users are last; asked without it                     |
| `--ci`                    | `doctor`: check this runner can ship, installing a missing tool                                                 |

## Exit codes

| Code | Means                                                  |
| ---- | ------------------------------------------------------ |
| `0`  | Done, or nothing to do                                 |
| `1`  | A step failed or was refused; what to run next is said |
| `2`  | The config has problems, each with its file and line   |

## `shiplane.config.ts`

```ts
import { changesetsVersioning } from "@shiplane/changesets";
import { cloudflarePagesStaticHosting } from "@shiplane/cloudflare-pages";
import { easMobileDistribution } from "@shiplane/eas";
import { flyServerHosting } from "@shiplane/fly";
import { gitSourceControl } from "@shiplane/git";
import { gitHubActionsCiPipeline, gitHubCodeHost } from "@shiplane/github";
import { npmPackageRegistry } from "@shiplane/npm";
import {
  backendService,
  defineRelease,
  internalTool,
  mobileApp,
  publishedPackage,
  releaseFlow,
  webApp,
} from "shiplane";

export default defineRelease({
  flow: releaseFlow({
    sourceControl: gitSourceControl(),
    codeHost: gitHubCodeHost(),
    ciPipeline: gitHubActionsCiPipeline(),
    versioning: changesetsVersioning(),
  }),
  deployApps: { promote: [{ from: "preview", to: "production" }] },
  modules: [
    backendService({ serverHosting: flyServerHosting() }),
    webApp({ staticHosting: cloudflarePagesStaticHosting() }),
    mobileApp({ mobileDistribution: easMobileDistribution() }),
    publishedPackage({ packageRegistry: npmPackageRegistry() }),
    internalTool(),
  ],
});
```

| Key               | Means                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flow`            | **Required.** One adapter per port: source control, code host, CI, versioning                                                                                                                                                                                                                                                                           |
| `modules`         | What ships, in release order. The first app is the GitHub Latest release                                                                                                                                                                                                                                                                                |
| `features`        | What runs after a ship, in order, such as `releaseComments()`                                                                                                                                                                                                                                                                                           |
| `units`           | Folders to look in. Default: the pnpm workspace, then `package.json` workspaces                                                                                                                                                                                                                                                                         |
| `tag`             | Tag format: `"package"` (`{name}@{version}`, default), `"plugin"` (`{name}--v{version}`, for Claude Code, Gemini CLI and Codex), `"single"` (`v{version}`), `"module"` (`{name}/v{version}`, Go modules), or your own. A format without `{name}` takes one unit                                                                                         |
| `display`         | `{ verbose, mascot }` defaults for the flags; `mascot` may be your own ([Mascot](./reference-output.md#mascot))                                                                                                                                                                                                                                         |
| `testComment`     | The test version's PR comment: `comments.table` (default), `comments.compact`, or your own text with `{branch}` `{commit}` `{table}` `{install}` `{history}` ([how-to](./how-to-test-versions.md#publish-a-test-version))                                                                                                                               |
| `testRelease`     | Which channel each branch's test release takes: `testReleases.nightly`, `.prerelease`, `.gitflow`, or `{ branch: channel }` with `*` patterns; unlisted branches publish a snapshot ([how-to](./how-to-test-versions.md#give-each-branch-a-channel))                                                                                                    |
| `via`             | `"ci"` (the flow's CI pipeline) or `"local"` (this machine): how an app ships when both ways can, so a ship stops asking. `--via` wins for one run; a way that cannot ship takes the other                                                                                                                                                              |
| `watch`           | `true` follows every CI run a ship starts until it ends, `false` never does (it prints the command instead); unset, a ship follows them in a terminal or with `--yes`. `--watch`/`--no-watch` win for one run. [Every case](./how-to-ci.md#watch-the-run-until-it-ends)                                                                                 |
| `releasePath`     | The steps a release goes through, in order, the last one where users are: `["staging", "production"]`. A step is required unless written `{ name: "testing", optional: true }`. [Rules](#release-path)                                                                                                                                                  |
| `deployApps`      | Deployed apps only, **required as soon as one deploys**: `{ promote: [{ from, to }], onBranch }`, the way to users and where a branch may deploy. [How-to](./how-to-destinations.md#deploy-apps-through-your-environments)                                                                                                                              |
| `publishPackages` | Published packages only: `{ channels, onBranch }`, where they publish and what a branch may publish. [How-to](./how-to-destinations.md#publish-packages-on-channels)                                                                                                                                                                                    |
| `prepare`         | A shell command run from the root before each unit ships from this machine or a runner, never before a CI dispatch, and [before a release](#build-before-a-release): `{unit}` its name, `{dir}` its folder, such as `"pnpm --filter {unit}... build"`. A failure fails that unit. Any other `{…}` fails loading: `unknown placeholder {app} in prepare` |
| `prLabels`        | The labels a release PR carries, such as `["type: chore"]`; each one the repository lacks is made first. None when unset                                                                                                                                                                                                                                |
| `runtime`         | The runtime the builds run on: `nodeRuntime()` (default). `nodeRuntime({ versions: ["~/tools/node/*"] })` looks in folders of your own first, one version per `*`. [Build before a release](#build-before-a-release)                                                                                                                                    |

### Release path

`releasePath` replaces `deployApps`, `publishPackages` and `testRelease`: one list for apps and
packages. Two commands follow it:

| Command                 | Does                                                                        |
| ----------------------- | --------------------------------------------------------------------------- |
| `pnpm shiplane`         | Ships what is new on main to the step where it starts                       |
| `pnpm shiplane promote` | Takes what a step runs to the next one, until the last one, where users are |

```ts
releasePath: [{ name: "testing", optional: true }, "staging", "production"],
modules: [
  backendService({ serverHosting: flyServerHosting() }), // all three steps
  mobileApp({
    mobileDistribution: easMobileDistribution(),
    releasePath: ["staging", "production"], // fewer steps of its own
  }),
],
```

- The last step is where users are: it is never optional.
- A module's own `releasePath` keeps the same names, in the same order, up to the same last step.
- `try` and `latest` cannot name a step: `try` is where a branch is tried, `latest` is the npm tag
  of the last step.

`pnpm shiplane try` works outside this path: [try a branch](how-to-try.md).

They suggest the step from what each one runs and how your last release went:

| Situation                                      | What happens                                                |
| ---------------------------------------------- | ----------------------------------------------------------- |
| Only one move makes sense                      | No menu. A promote and a ship to users still ask to confirm |
| A required step has not run this code          | It comes first, and nothing after it is offered             |
| This version already reached a step            | A fix goes back to that step                                |
| A new version                                  | The step your last release started at is selected           |
| A step already runs this code                  | It is hidden                                                |
| An optional step your last release did not use | It is under "Other steps"                                   |
| The first release ever                         | Every step is shown, the first one selected                 |
| A ship is still running                        | It says so and stops: a second one never starts             |
| Main has changes the step before never ran     | It offers to ship them there first                          |

`--to <step>` names the step yourself. Going past an optional step asks first; a required one cannot
be skipped. `--yes` takes the suggestion, never skips a step and never ships to users: there, a
person types the step's name. Source: `src/domain/nextMove.ts`.

Source: `src/application/config/defineRelease.ts`. A `release.config.ts` still loads, with a line
saying to rename it.

**Release order:** by module in `modules` order, then by name. An app reading another's value
(`${units.api.url}`) must come after it, or loading fails and names the module to move.

### Build before a release

`pnpm shiplane` builds every picked unit before it writes anything: no release PR, tag or publish
happens before every build passed. It runs after the sign-in and env checks, with `--yes` too.

| The config           | What runs for each picked unit                                                               |
| -------------------- | -------------------------------------------------------------------------------------------- |
| Has a `prepare`      | That command, from the root                                                                  |
| Has none             | Its `buildCommand`, else its `build` script; the workspace packages it uses first, if needed |
| Has nothing to build | Nothing                                                                                      |

- **A picked unit always builds**, even when its build looks current, and once even when another
  picked unit uses it. One failure stops the run.
- **After a release PR merges**, what ships from this machine builds again: its version moved.
- **With no release PR to merge**, a unit built here is not built again before it ships. A `prepare`
  still runs again before each ship when several units are picked, since one may overwrite what
  another wrote.
- **A build that changes tracked files** stops the run: they would join the release PR.
- **Before the first question**, the Node.js on PATH is checked against every range the root, each
  unit that builds and their direct dependencies ask of it. When it misses one, or its version
  cannot be read, the release builds with the newest installed version that meets them all, from
  where nvm, fnm, volta, mise, asdf or n keep theirs (folders in `runtime` first), without a word. A
  range it cannot read counts as met. It never installs one: when a version that misses is read and
  none installed fits, the run stops there with an error, naming what needs which version.
- `ship`, `promote` and test versions are unchanged.

Source: `src/application/buildBeforeRelease.ts`.

### Build before publishing

Right before a package publishes, shiplane runs its `buildCommand`, else its `build` script, when
its build is missing or out of date. It never runs when the config has a `prepare`, which always
runs instead, and never for an app its host builds.

| It builds when                                                               | Compared with            |
| ---------------------------------------------------------------------------- | ------------------------ |
| An entry file (`main`, `module`, `types`, `bin`, `exports`) is missing       | `publishConfig` wins     |
| A source, a root file or a workspace package it uses is newer than an entry  | Entries git ignores only |
| No entry is a file git ignores, so nothing says whether the build is current |                          |

The workspace packages it uses are checked and built first, development ones included. A failed
build publishes nothing. `--dry-run` shows the command, marked "if needed".

Source: `src/application/buildIfNeeded.ts`.

## `shiplane.unit.yml`

One per app, next to its `package.json`, which gives its name and version. Every module has one;
[`examples/repository`](../../packages/shiplane/examples/repository/shiplane.config.ts) holds one of
each.

```yaml
module: backend-service # a module of shiplane.config.ts
app: # every other key belongs to that module's plugin
  preview: acme-api-preview
  production: acme-api
url: ${units.other.url} # another unit's value, same environment
checkEnvBeforeDeploy: # env var names a deploy waits for, read on the platform
  - SENTRY_DSN
secrets: # secrets the app's own scripts read in CI, passed by ship.yml
  - SENTRY_AUTH_TOKEN
```

- A map keyed by the steps its module goes through, all of them, is a value per environment. It may
  also hold `try`: the one place a branch is tried.
- An unknown key or module is refused, with its line and the closest match.
- `shiplane docs <module>` lists every key and its default. Keys per plugin:
  [Plugins](./plugins.md).
- A `release.unit.yml` still loads, with a line saying to rename it.
- `checkEnvBeforeDeploy` belongs to shiplane, not to the module. It is one list for every
  environment, or `all` plus a list per environment. Each name is UPPER_SNAKE. A name not listed is
  never checked. See [Check env before deploy](./how-to-apps.md#check-env-before-deploy).
- `secrets` belongs to shiplane too: the secrets the app's own scripts read on a runner, such as a
  source map upload token read after `eas update`. No adapter can know them, so `ship.yml` passes
  them by name and `shiplane doctor` counts them as needed. Each name is UPPER_SNAKE.

## Modules

| Module                                  | `module:`           | Takes a plugin for   |
| --------------------------------------- | ------------------- | -------------------- |
| `backendService({ serverHosting })`     | `backend-service`   | Server hosting       |
| `webApp({ staticHosting })`             | `web-app`           | Static hosting       |
| `mobileApp({ mobileDistribution })`     | `mobile-app`        | Mobile distribution  |
| `publishedPackage({ packageRegistry })` | `published-package` | A package registry   |
| `agentPlugin()`                         | `agent-plugin`      | Nothing: see below   |
| `internalTool()`                        | `internal-tool`     | Nothing: tagged only |

`agentPlugin()` is a plugin for coding agents. The release PR writes its version into each agent
manifest in its folder that has one: `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`,
`.cursor-plugin/plugin.json`, `gemini-extension.json`. Then it is tagged; nothing deploys it. Pair
it with `tag: "plugin"`.

A published package, an agent plugin and an internal tool have no environment, so a run names none:
it asks to release them live, not to preview. A repository mixing them with an app that deploys
reads `preview`, since the app does go there.

Each takes an optional `name`, for two modules of one kind:
`backendService({ name: "workers", ... })` then `module: workers`. Source: `src/modules/`.

## Safety

- **Sign-ins first.** `shiplane` checks the picked units' tools before writing anything, and offers
  each fix.
- **Tool versions before sign-ins.** Each tool an adapter runs is read at once, in parallel. One
  missing or older than the adapter supports stops the run, naming both versions and the command; in
  a terminal it offers that command, runs it and reads the version again. `--yes` never upgrades. A
  newer release only prints one line, one command per installer:

  ```text
  │  ↑ Upgrades available: gh 2.40.1 → 2.63.0, git 2.39.5 → 2.47.1  (brew upgrade gh git)
  ```

  Nothing prints when every tool is current. Newest releases come from the npm registry or the
  tool's release page, within 2 seconds, kept a day in the user cache folder (`$XDG_CACHE_HOME`,
  `~/Library/Caches` or `%LOCALAPPDATA%`, then `shiplane/tool-releases.json`), and are never looked
  up on CI (`CI` or `GITHUB_ACTIONS` set). A version that cannot be read, or a lookup that fails or
  is slow, is a dim note and never stops the run. `shiplane doctor` prints one line per tool: `✓`
  current, `↑` a newer release, `✗` missing or too old.

- **Undo on failure.** A failed step undoes what ran, newest first: PRs closed, branches deleted,
  tags removed, back on `main`. A tag already pushed stays on origin, said with `shiplane tag` to
  finish its notes. What it cannot undo is printed as commands.
- **Retries.** A dropped push or pull is tried twice more, after 2s then 10s.
- **Where users are asks.** You type its name to start, and `--yes` is refused there.
- **Ctrl-C asks first.** While a deploy or publish runs from this machine, Ctrl-C does not reach the
  command: shiplane asks `Stop the release? … Type stop to stop:`. Only `stop` ends it, cutting the
  command off and marking its deployment failed; anything else, or another Ctrl-C, says
  `Still shipping.` and the command goes on. These commands read no keyboard input, so one that asks
  fails with its own error instead. With no terminal (CI, a pipe) or on SIGTERM, it stops at once.
- **One one-time code per test release.** Every package is built and packed first, needing no code;
  then they publish back to back, a few seconds each, inside one code's 30 seconds, each straight
  under its npm tag. shiplane tries without a code: a token that skips 2FA never sees a question.
  When npm answers `EOTP`, a terminal asks `npm one-time code` once and runs the same command again;
  the code is kept for the rest of the run. As it is typed, each digit turns to `*` once the next
  one lands, and all of them once Enter is pressed; Enter waits until a code is typed. Without a
  terminal, or on Ctrl-C, nothing more is published and shiplane names the same command with
  `--otp <code>`, which hands the code to every npm write in `NPM_CONFIG_OTP`. A rerun counts a
  version npm already holds as published. On GitHub Actions no code is asked: npm trusted publishing
  signs each publish in.
- **A forced version says why.** Any version but the computed one takes a line for the release
  notes, and a version versioning cannot land on stops the run before anything is written.

Source: `src/application/steps.ts`, `src/application/requirements.ts`, `src/application/targets.ts`,
`src/application/toolVersions.ts`, `src/application/ship.ts`, `src/application/chooseVersion.ts`.

## Test versions

With `releasePath`, every step before the last ships a test version, `1.3.0-<step>.<n>`:

| Rule              | What happens                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Its version       | What the pending changesets would release, the step's name, then a number from 0          |
| Its number        | Read from git tags, and from npm for a package, so none is used twice                     |
| Packages together | A `fixed` group of changesets shares one number                                           |
| Its tag           | `api@1.3.0-staging.0`, pushed before anything ships                                       |
| On npm            | Published at once under the step's name: `npm i sdk@staging`. The last step uses `latest` |
| Your files        | `package.json` holds it for the build only, then is put back                              |
| Changesets        | Stay pending until the last step                                                          |
| Through the CI    | `ship.yml` runs on the tag, to `<provider>/<step>`                                        |
| GitHub Releases   | None: release notes compare with the last version your users got                          |

A package's very first version on npm also becomes `latest`, whatever its tag: npm always gives a
package one.

## Deploy records

One GitHub deployment per ship, on the `<provider>/<environment>` environment. GitHub keeps its tag,
commit, status and date; its payload holds the rest:

| Field         | Holds                                                           | Example                    |
| ------------- | --------------------------------------------------------------- | -------------------------- |
| `format`      | The format's version, so later versions read old records        | `1`                        |
| `unit`        | The unit's name                                                 | `api`                      |
| `version`     | What shipped                                                    | `1.3.0`                    |
| `branch`      | The branch it came from                                         | `main`                     |
| `environment` | Where it went                                                   | `production`               |
| `provider`    | The platform                                                    | `fly`                      |
| `target`      | Its name there: the Fly app, the Pages project, the npm package | `acme-api`                 |
| `url`         | Where to open it, `null` when there is nowhere                  | `https://acme-api.fly.dev` |
| `via`         | What ran it: `ci` or `local`                                    | `ci`                       |
| `awaits`      | What a person still approves, only when there is something      | `approve sdk@1.0.0 on npm` |

How the next run checks each one:
[What runs where](./explanation.md#what-runs-where-is-read-from-the-platform).

## Example

[`examples/render-server-hosting.ts`](../../packages/shiplane/examples/render-server-hosting.ts)
defines a server hosting plugin with settings, requirements and jobs;
`packages/shiplane-integration/src/__tests__/writeAPlugin.test.ts` runs it against the contract.
