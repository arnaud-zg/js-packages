[🏠 Home](../../README.md) · [📚 Docs](../README.md) ·
[`shiplane`](../../packages/shiplane/README.md) · [🚀 Tutorial](./tutorial.md) ·
[🛠️ How-to](./how-to.md) › **🛠️ Release path** · [📖 Reference](./reference.md) ·
[🔌 Plugins](./plugins.md) · [💡 Explanation](./explanation.md)

# 🛠️ How-to: choose your release path

`releasePath` says which steps a release goes through, in order. The last one is where your users
are. Copy the case that looks like yours.

| Your repository                           | Go to                                                             |
| ----------------------------------------- | ----------------------------------------------------------------- |
| Publishes packages, nothing to test first | [Straight to users](#straight-to-users): write nothing            |
| Deploys an app, or wants a test step      | [Test first, then users](#test-first-then-users)                  |
| Has a step you skip at times              | [Let a step be skipped](#let-a-step-be-skipped)                   |
| Wants a ready-made path                   | [Start from a preset](#start-from-a-preset)                       |
| Wants early versions, with its own steps  | [Publish early versions](#publish-early-versions-of-packages)     |
| Ships apps and packages                   | [Ship apps and packages](#ship-apps-and-packages-together)        |
| Has an app that needs fewer steps         | [Give one kind its own path](#give-one-kind-of-unit-its-own-path) |

The names are yours: `preview`, `staging`, `qa`. The examples leave out `flow`, which never changes
with the path. After a change, `pnpm shiplane status` prints your path back.

## Straight to users

**Packages:** write no `releasePath`. They go to `production`, and npm users get them with
`npm i my-lib`.

```ts
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: production (users)
```

**Apps:** name the one step.

```ts
releasePath: ["production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

## Start from a preset

A preset is a whole path, by its name:

| Preset                     | Steps                                                         | Fits                                 |
| -------------------------- | ------------------------------------------------------------- | ------------------------------------ |
| `"early-access"`           | `nightly`, `alpha`, `beta`, `rc`, optional, then `production` | Packages with early versions         |
| `"preview-first"`          | `preview`, then `production`, both required                   | Apps checked before users get them   |
| `"straight-to-production"` | `production`                                                  | Anything that goes straight to users |

Every step has [`autoRelease`](#release-to-a-step-from-github-actions-alone), `production` too:
**shiplane merges the release PR itself, without a review.** A path you write as a list has it off.

```ts
releasePath: "early-access",
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: nightly (optional) → alpha (optional) → beta (optional) → rc (optional) → production (users)
```

This is how [js-packages](https://github.com/arnaud-zg/js-packages) releases. For an app:

```ts
releasePath: "preview-first",
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

```text
Release path: preview → production (users)
```

To change a preset, name it, then only the steps that differ. `false` leaves a step out:

```ts
releasePath: {
  preset: "early-access",
  steps: {
    alpha: false,
    production: { autoRelease: false }, // a person merges the release PR
  },
},
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: nightly (optional) → beta (optional) → rc (optional) → production (users)
```

A step takes `optional`, `autoRelease` and `quests`. For other names or another order, write the
list yourself, as below.

In `shiplane.yml`, it is the same: `releasePath: early-access`, or:

```yaml
releasePath:
  preset: early-access
  steps:
    alpha: false
    production: { autoRelease: false }
```

## Test first, then users

```ts
releasePath: ["staging", "production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

```text
Release path: staging → production (users)
```

`pnpm shiplane` makes the version and ships it to `staging`. `pnpm shiplane promote` takes that same
version to `production`, even when `main` moved on since.

Then say which app each step uses, in the unit file:

```yaml
# apps/site/shiplane.unit.yml
module: web-app
project:
  staging: acme-site-staging
  production: acme-site
```

**For packages**, make the test step [optional](#publish-early-versions-of-packages). A required one
publishes the real version before you approve it, and a range such as `^1.2.0` can install it.
`pnpm shiplane doctor` warns about it, and about two steps that share one place.

**For a mobile app on EAS**, use two steps at most, with the names of the profiles in `eas.json`.

## Let a step be skipped

A step is required, unless you mark it optional:

```ts
releasePath: [{ name: "testing", optional: true }, "staging", "production"],
modules: [backendService({ serverHosting: flyServerHosting() })],
```

```text
Release path: testing (optional) → staging → production (users)
```

| Step                  | Version           | Promoted?                     | Can hold back a release? |
| --------------------- | ----------------- | ----------------------------- | ------------------------ |
| Required, the default | `1.3.0`           | Yes, the same tag goes on     | Yes                      |
| `optional: true`      | `1.3.0-testing.0` | Never: it is a temporary test | No                       |

The last step is never optional.

## Ask for proof before a step

Give a step `quests`: what a version must meet before it goes there.

```ts
releasePath: [
  { name: "rc", optional: true },
  {
    name: "production",
    quests: { "Had time to break": testedFor({ days: 2, on: "rc" }) },
  },
],
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
  ! my-lib: Had time to break 1 more day on rc
Go to production anyway? my-lib: Had time to break, 1 more day on rc.
```

A person can still go on: the suggested answer is no. `--yes` and CI stop there. `testedFor`, from
`shiplane`, counts from when the step got exactly this code, so a new change starts it again. Any
[`maturity-score` quest](../maturity-score/reference.md#quests) fits, such as
`"Bug free": githubIssues()` from `@maturity-score/github`, and so does
[one of your own](../maturity-score/how-to.md#write-your-own-quest). Quests need
`shiplane.config.ts`: YAML holds none.

## Release to a step from GitHub Actions alone

Give the step `autoRelease`, for when nobody has a laptop at hand, or an agent releases a preview:

```ts
releasePath: [{ name: "preview", autoRelease: true }, "production"],
modules: [webApp({ staticHosting: cloudflarePagesStaticHosting() })],
```

1. Run `pnpm shiplane doctor`: it offers to give `ship.yml` the right to push tags and open pull
   requests. Merge the change.
2. On GitHub, in **Settings › Actions › General**, tick **Allow GitHub Actions to create and approve
   pull requests**. `pnpm shiplane doctor` then prints `✓ runs may open the release PR`.
3. Start the **Ship** workflow on `main`, naming the apps:

```sh
gh workflow run ship.yml --ref main -f units="site admin" -f destination=cloudflare-pages/preview
```

Each app gets its version, its tag and its deployment.

To let a run take that version to your users too, give the last step `autoRelease`:

```ts
releasePath: [
  { name: "preview", autoRelease: true },
  { name: "production", autoRelease: true },
],
```

Start the workflow again with `cloudflare-pages/production`, naming the apps.

| The run goes to | What it does                                                                         |
| --------------- | ------------------------------------------------------------------------------------ |
| `preview`       | Opens the release PR of the apps named, merges it, tags each version and ships it    |
| `production`    | Ships the tag `preview` runs, and publishes its release notes. No PR, no new version |

**Nobody reviews that PR: starting the run is the yes.** To read it first, start the run with
`dry-run`, or merge the release PR yourself: the run then only tags and ships. Without `autoRelease`
on `production`, it stays manual.

To go back, name the version: `-f units=site@1.2.0`. To release every week, start the same two runs
from a workflow of your own on a `schedule`: one with nothing new ends green and ships nothing. From
your laptop, `autoRelease` also merges the release PR for you, once you typed where it goes:
[merge release PRs without a review](./how-to-release.md#merge-release-prs-without-a-review).

Every rule: [a step with `autoRelease`](./reference-ci.md#a-step-with-autorelease).

## Publish early versions of packages

Use only the steps a release needs: a patch may go straight to users, a big change may start at
`nightly`. Each is temporary: `production` always releases what is on `main`. For these steps with
`autoRelease` on, take [the `early-access` preset](#start-from-a-preset).

```ts
releasePath: [
  { name: "nightly", optional: true },
  { name: "beta", optional: true },
  { name: "rc", optional: true },
  "production",
],
modules: [publishedPackage({ packageRegistry: npmPackageRegistry() })],
```

```text
Release path: nightly (optional) → beta (optional) → rc (optional) → production (users)
```

| Step         | Version           | Install with           | Use it when                          |
| ------------ | ----------------- | ---------------------- | ------------------------------------ |
| `nightly`    | `1.3.0-nightly.0` | `npm i my-lib@nightly` | Someone wants what is on main today  |
| `beta`       | `1.3.0-beta.0`    | `npm i my-lib@beta`    | The features are done, to be checked |
| `rc`         | `1.3.0-rc.0`      | `npm i my-lib@rc`      | It is ready, unless someone objects  |
| `production` | `1.3.0`           | `npm i my-lib`         | Everyone gets it                     |

## Ship apps and packages together

The app is tested first, the packages go straight to users:

```ts
releasePath: ["staging", "production"],
modules: [
  backendService({ serverHosting: flyServerHosting() }),
  publishedPackage({ packageRegistry: npmPackageRegistry(), releasePath: ["production"] }),
],
```

One command releases both: `pnpm shiplane` asks where each goes.

## Give one kind of unit its own path

Write `releasePath` on the module that needs fewer steps:

```ts
releasePath: ["testing", "preview", "production"],
modules: [
  backendService({ serverHosting: flyServerHosting() }), // all three
  mobileApp({
    mobileDistribution: easMobileDistribution(),
    releasePath: ["preview", "production"], // EAS takes two
  }),
  publishedPackage({
    packageRegistry: npmPackageRegistry(),
    releasePath: ["production"], // straight to users
  }),
],
```

Keep the names and the order of the main path. A unit joins the release at its own first step: here
the packages get their version at `production`.

## In YAML

```yaml
releasePath:
  - { name: testing, optional: true }
  - { name: staging, autoRelease: true }
  - production
modules:
  - use: mobile-app
    releasePath: [staging, production]
    with: { mobileDistribution: eas }
```

## See also

- [Release](./how-to-release.md): what to run once the path is written.
- [Try a branch](./how-to-try.md): ship a branch outside the path.
- [Release path](./reference.md#release-path): every rule.

## Example

[`examples/repository/shiplane.config.ts`](../../packages/shiplane/examples/repository/shiplane.config.ts)
ships five kinds of unit through `preview` and `production`. Every config above is run by
`packages/shiplane-integration/src/__tests__/releasePathPage.e2e.test.ts`.
